"""Compose desktop-size action clips on CPU from the supplied transparent character poses."""

import argparse
import math
import shutil
import struct
import subprocess
import tempfile
import wave
from pathlib import Path

from PIL import Image, ImageOps

SIZE = 360
OUTPUT_SIZE = 576
FPS = 24
CLEAR = (0, 0, 0, 0)


def read_poses(ffmpeg, path):
    for decoder in ('libvpx-vp9', 'libvpx'):
        command = [ffmpeg, '-v', 'error', '-c:v', decoder, '-i', str(path), '-an',
                   '-vf', f'fps={FPS},scale={SIZE}:{SIZE}:force_original_aspect_ratio=increase,crop={SIZE}:{SIZE},format=rgba',
                   '-frames:v', str(FPS * 3), '-f', 'rawvideo', 'pipe:1']
        decoded = subprocess.run(command, capture_output=True)
        if decoded.returncode == 0 and decoded.stdout:
            stride = SIZE * SIZE * 4
            frames = [Image.frombytes('RGBA', (SIZE, SIZE), decoded.stdout[i:i + stride])
                      for i in range(0, len(decoded.stdout), stride)]
            if min(frames[0].getchannel('A').getextrema()) < 255:
                return frames
    raise ValueError(f'Cannot decode a transparent VP8/VP9 pose: {path}')


def ease(t, start, end):
    x = max(0, min(1, (t - start) / (end - start)))
    return x * x * (3 - 2 * x)


def pose(frame, x=0, y=0, angle=0, turn=1, stretch=1):
    if turn < 0:
        frame = ImageOps.mirror(frame)
    if abs(turn) < 0.99:
        squeezed = frame.resize((max(1, round(SIZE * abs(turn))), SIZE), Image.Resampling.BICUBIC)
        frame = Image.new('RGBA', frame.size, CLEAR)
        frame.alpha_composite(squeezed, ((SIZE - squeezed.width) // 2, 0))
    if stretch != 1:
        height = round(SIZE * stretch)
        shifted = Image.new('RGBA', frame.size, CLEAR)
        shifted.alpha_composite(frame.resize((SIZE, height), Image.Resampling.BICUBIC), (0, round(300 * (1 - stretch))))
        frame = shifted
    if angle:
        frame = frame.rotate(angle, Image.Resampling.BICUBIC, center=(SIZE // 2, 295))
    canvas = Image.new('RGBA', frame.size, CLEAR)
    canvas.alpha_composite(frame, (round(x), round(y)))
    return canvas


def animate_pose(action, frame, t):
    if action == 'grab':
        float_phase = math.sin(t * math.tau / 1.5)
        return pose(frame, y=-7 - 5 * float_phase, angle=3 * float_phase, stretch=1.035)
    if action == 'drop':
        landed = 1 - ease(t, .0, .35)
        squash = math.sin(math.pi * ease(t, .025, .325))
        return pose(frame, y=-10 * landed + 5 * squash, angle=4 * landed, stretch=1 - .055 * squash)
    if action == 'handoff_in':
        entering = 1 - ease(t, .0, .68)
        return pose(frame, x=-SIZE * entering, y=-16 * math.sin(math.pi * entering), angle=6 * entering)
    if action == 'handoff_out':
        leaving = ease(t, .14, .76)
        return pose(frame, x=SIZE * leaving, y=-15 * math.sin(math.pi * leaving), angle=-6 * leaving)
    step = math.sin(t * math.tau * 1.55)
    dance = ease(t, 0, .32) - ease(t, 1.6, 2.12)
    turning = ease(t, 1.14, 1.92)
    leaving = ease(t, 1.85, 2.65)
    turn = math.cos(math.tau * turning)
    return pose(frame, x=20 * dance * step + SIZE * leaving,
                y=-31 * dance * abs(step), angle=12 * dance * step - 9 * leaving,
                turn=math.copysign(.62 + .38 * abs(turn), turn))


def encode(ffmpeg, destination, duration, render):
    command = [ffmpeg, '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba',
               '-s', f'{SIZE}x{SIZE}', '-r', str(FPS), '-i', 'pipe:0', '-an',
               '-vf', f'scale={OUTPUT_SIZE}:{OUTPUT_SIZE}:flags=bicubic', '-c:v', 'libvpx-vp9',
               '-pix_fmt', 'yuva420p', '-b:v', '0', '-crf', '28', '-deadline', 'good',
               '-cpu-used', '4', '-row-mt', '1', str(destination)]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
        for index in range(round(duration * FPS)):
            encoder.stdin.write(render(index, index / FPS).tobytes())
        encoder.stdin.close()
        if encoder.wait():
            raise RuntimeError(f'Could not encode {destination.name}')


def make_actions(assets, output, ffmpeg='ffmpeg'):
    """Write new optional actions. A supplied finished action takes precedence."""
    for role in ('xiaofeiyu', 'doubao'):
        directory = output / role
        directory.mkdir(parents=True, exist_ok=True)
        actions = {'grab': 1.5, 'drop': .375, 'handoff_in': .82, 'handoff_out': .82, 'off_duty': 2.75}
        needed = {action: duration for action, duration in actions.items()
                  if not (directory / f'{action}.webm').is_file()}
        if not needed:
            continue
        default = read_poses(ffmpeg, assets / role / 'idle.webm')
        speaking = read_poses(ffmpeg, assets / role / 'speaking.webm') if (
            role == 'xiaofeiyu' and 'off_duty' in needed) else default
        with tempfile.TemporaryDirectory(dir=directory) as temporary:
            for action, duration in needed.items():
                def render(index, t):
                    poses = speaking if action == 'off_duty' and role == 'xiaofeiyu' and .15 < t < 2.15 else default
                    frame = poses[index % len(poses)]
                    if action == 'off_duty' and role == 'doubao':
                        return animate_pose('handoff_out', frame, t / 3)
                    return animate_pose(action, frame, t)

                staged = Path(temporary) / f'{action}.webm'
                encode(ffmpeg, staged, duration, render)
                shutil.move(staged, directory / staged.name)
                print(f'{role}/{staged.name}', flush=True)

    sound = output / 'doubao' / 'handoff_in.wav'
    if not sound.exists():
        # A short ceramic-like cue for the clay coffee mug. Breeze output can replace it.
        sample_rate = 24_000
        with wave.open(str(sound), 'wb') as audio:
            audio.setparams((1, 2, sample_rate, 0, 'NONE', 'not compressed'))
            for sample in range(sample_rate // 5):
                t = sample / sample_rate
                ring = math.sin(math.tau * 1080 * t) + .35 * math.sin(math.tau * 1760 * t)
                signal = int(5000 * ring * min(1, t * 2000) * math.exp(-t * 32))
                audio.writeframesraw(struct.pack('<h', signal))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assets', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    args = parser.parse_args()
    make_actions(args.assets, args.output, args.ffmpeg)
