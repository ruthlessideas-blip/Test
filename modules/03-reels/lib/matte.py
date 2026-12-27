"""Cuts the person out of a clip as a see-through video, so words can sit behind them.
Usage: matte.py clip.mp4 person.webm model.onnx. Prints how much of the frame they fill and where their head starts."""
import hashlib, json, os, subprocess, sys, urllib.request
import numpy as np
import onnxruntime as ort

# MODNet, Apache 2.0, 26 MB. Fixed version, checked before it is used. The 6 MB quantized file is slower on a CPU and cuts people badly.
URL = "https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model.onnx"
SHA = "07c308cf0fc7e6e8b2065a12ed7fc07e1de8febb7dc7839d7b7f15dd66584df9"
W, H, EVERY = 288, 512, 2
clip, out, model = sys.argv[1:4]
if not os.path.exists(model):
    os.makedirs(os.path.dirname(model), exist_ok=True)
    with urllib.request.urlopen(URL, timeout=60) as r: data = r.read()
    if hashlib.sha256(data).hexdigest() != SHA: sys.exit("The cutout model did not match its checksum.")
    with open(model + ".part", "wb") as f: f.write(data)
    os.replace(model + ".part", model)
net = ort.InferenceSession(model, providers=["CPUExecutionProvider"]); name = net.get_inputs()[0].name
read = subprocess.Popen(["ffmpeg", "-v", "error", "-i", clip, "-vf", f"scale={W}:{H}", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], stdout=subprocess.PIPE)
write = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-i", clip, "-f", "rawvideo", "-pix_fmt", "gray", "-s", f"{W}x{H}", "-r", "30", "-i", "-", "-filter_complex",
    "[1]scale=1080:1920:flags=bicubic,format=gray[a];[0]format=yuv420p[v];[v][a]alphamerge,format=yuva420p", "-c:v", "libvpx", "-auto-alt-ref", "0", "-b:v", "9M", "-deadline", "realtime", "-cpu-used", "6", "-g", "30", "-an", out], stdin=subprocess.PIPE)
def cut(raw):
    x = np.frombuffer(raw, np.uint8).reshape(H, W, 3).astype(np.float32).transpose(2, 0, 1)[None] / 127.5 - 1
    return np.clip(net.run(None, {name: x})[0][0, 0], 0, 1)
tops, fills, last, waiting, i = [], [], None, 0, 0
def put(a): write.stdin.write((a * 255).astype(np.uint8).tobytes())
while len(raw := read.stdout.read(W * H * 3)) == W * H * 3:
    if i % EVERY: waiting += 1
    else:
        a = cut(raw); fills.append(float(a.mean())); rows = np.flatnonzero((a > .6).sum(1) > W * .06)
        if len(rows): tops.append(rows[0] / H)
        # Every second frame is worked out from its neighbours, which halves the time and calms flicker.
        for _ in range(waiting): put((last + a) / 2)
        waiting = 0; put(a); last = a
    i += 1
for _ in range(waiting): put(last)
write.stdin.close(); read.wait()
if write.wait() or not i: sys.exit("FFmpeg could not write the cutout.")
print(json.dumps({"fill": round(float(np.median(fills)), 3), "top": round(float(np.percentile(tops, 10)), 3) if tops else None}))
