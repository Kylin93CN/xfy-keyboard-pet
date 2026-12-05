"""Render whole-character pose sheets into independent alpha WebM idle clips."""

import math
from pathlib import Path

import cv2
import numpy as np
from PIL import Image, ImageDraw

from make_preview_actions import CLEAR, FPS, SIZE, encode, read_poses


RICE_APPEARS = 2.30
POSE_TIMES = {
    'xiaofeiyu': [(0, -1), (.19, 0), (.43, 1), (.94, 1), (1.10, 0), (1.34, 2), (1.91, 2),
                 (2.10, 0), (RICE_APPEARS, 0), (2.35, 3), (2.62, 3), (2.87, 4), (3.12, 5),
                 (3.36, 4), (3.59, 5), (3.94, 5), (4.17, -1)],
    'doubao': [(0, -1), (.18, 0), (.51, 1), (.88, 2), (1.19, 3), (1.66, 3), (1.99, 4),
               (2.41, 4), (2.79, 5), (3.29, 5), (3.67, 2), (3.93, 1), (4.13, -1)],
}
REFUSAL_TIMES = {
    'stomp': [(0, -1), (.17, 0), (.32, 1), (.54, 2), (.69, 2), (.82, 1), (1.02, 2), (1.13, 2), (1.25, 0), (1.45, 3)],
    'idle_upset': [(0, 3), (.58, 3), (.98, 4), (1.62, 4), (2.0, 3), (2.65, 3), (3.0, 5), (3.36, -1)],
}


def atlas_poses(path, baseline):
    with Image.open(path) as image:
        sheet = image.convert('RGBA')
    if sheet.width % 3 or sheet.height % 2:
        raise ValueError(f'{path.name} must contain a 3 × 2 pose grid')
    width, height = sheet.width // 3, sheet.height // 2
    baseline_box = baseline.getchannel('A').point(lambda value: 255 if value > 55 else 0).getbbox()
    if not baseline_box:
        raise ValueError(f'{path.name} baseline has no visible character')
    poses = []
    for index in range(6):
        row, column = divmod(index, 3)
        cell = sheet.crop((column * width, row * height, (column + 1) * width, (row + 1) * height))
        alpha = cell.getchannel('A').point(lambda value: max(0, min(255, round((value - 19) * 255 / 231))))
        box = alpha.point(lambda value: 255 if value > 70 else 0).getbbox()
        if box is None or box[1] <= 1 or box[3] >= height - 1:
            raise ValueError(f'{path.name} pose {index + 1} is empty or clipped')
        cell.putalpha(alpha)
        poses.append((cell, box))

    reference = poses[0][1]
    scale = (baseline_box[3] - baseline_box[1]) / (reference[3] - reference[1])
    center = (baseline_box[0] + baseline_box[2]) / 2
    initial_center = (reference[0] + reference[2]) / 2
    fitted = []
    for cell, box in poses:
        frame = Image.new('RGBA', (SIZE, SIZE), CLEAR)
        cropped = cell.crop((max(0, box[0] - 4), max(0, box[1] - 4), min(width, box[2] + 4), min(height, box[3] + 4)))
        resized = cropped.resize((round(cropped.width * scale), round(cropped.height * scale)), Image.Resampling.LANCZOS)
        drift = ((box[0] + box[2]) / 2 - initial_center) * scale * .36
        frame.alpha_composite(resized, (round(center + drift - resized.width / 2), round(baseline_box[3] + 4 * scale - resized.height)))
        fitted.append(frame)
    return fitted


def motion_morpher(poses):
    grid_x, grid_y = np.meshgrid(np.arange(SIZE, dtype=np.float32), np.arange(SIZE, dtype=np.float32))
    images = {index: np.asarray(pose).astype(np.float32) / 255 for index, pose in poses.items()}
    grays = {}
    for index, image in images.items():
        alpha = image[:, :, 3:4]
        grays[index] = cv2.cvtColor(np.uint8(255 * (image[:, :, :3] * alpha + .55 * (1 - alpha))), cv2.COLOR_RGB2GRAY)
        image[:, :, :3] *= alpha
    flows = {}
    tracker = cv2.DISOpticalFlow_create(cv2.DISOPTICAL_FLOW_PRESET_MEDIUM)

    def flow(a, b):
        if (a, b) not in flows:
            flows[a, b] = tracker.calc(grays[a], grays[b], None)
        return flows[a, b]

    def warp(image, motion, portion):
        return cv2.remap(image, grid_x - motion[:, :, 0] * portion, grid_y - motion[:, :, 1] * portion,
                         cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)

    def morph(a, b, phase):
        if a == b or phase <= .005:
            return poses[a]
        if phase >= .995:
            return poses[b]
        phase = phase * phase * (3 - 2 * phase)
        left = warp(images[a], flow(a, b), phase)
        right = warp(images[b], flow(b, a), 1 - phase)
        mixed = left * (1 - phase) + right * phase
        mixed[:, :, :3] /= np.maximum(mixed[:, :, 3:4], 1 / 255)
        return Image.fromarray(np.uint8(np.clip(mixed * 255, 0, 255)))

    return morph


def rice_flash(frame, since_pop):
    if not 0 <= since_pop < .31:
        return frame
    progress = since_pop / .31
    accents = Image.new('RGBA', frame.size, CLEAR)
    pen = ImageDraw.Draw(accents)
    pen.arc((140, 204, 222, 260), 190, 295, fill=(255, 188, 70, round(130 * (1 - progress))), width=3)
    pen.arc((140, 204, 222, 260), 15, 117, fill=(255, 188, 70, round(130 * (1 - progress))), width=3)
    for horizontal, vertical, size in [(-40, -5, 12), (-31, -25, 7), (38, -11, 12), (28, -29, 7), (45, 8, 6)]:
        x = 180 + horizontal * (.80 + .44 * progress)
        y = 232 + vertical - 10 * progress
        length = size * (1 - .42 * progress)
        opacity = round(247 * (1 - progress))
        pen.polygon([(x, y - length), (x + length * .36, y - length * .30),
                     (x + length * .71, y), (x + length * .34, y + length * .29),
                     (x, y + length), (x - length * .34, y + length * .29),
                     (x - length * .71, y), (x - length * .36, y - length * .30)],
                    fill=(255, 209, 110, opacity))
    return Image.alpha_composite(frame, accents)


def pose_clip(role, sheet, source_assets, destination, ffmpeg='ffmpeg', action='idle'):
    if action != 'idle' and role != 'xiaofeiyu':
        raise ValueError('The refusal performance is only defined for Xiaofeiyu')
    baseline = read_poses(ffmpeg, source_assets / role / 'idle.webm')[0]
    poses = dict(enumerate(atlas_poses(sheet, baseline)))
    poses[-1] = baseline
    times = POSE_TIMES[role] if action == 'idle' else REFUSAL_TIMES[action]
    morph = motion_morpher(poses)
    sneaking = role == 'xiaofeiyu' and action == 'idle'

    def draw(_, now):
        for (start, a), (end, b) in zip(times, times[1:]):
            if now < end:
                frame = poses[b] if sneaking and start == RICE_APPEARS else morph(a, b, (now - start) / (end - start))
                return rice_flash(frame, now - RICE_APPEARS) if sneaking else frame
        return poses[times[-1][1]]

    destination.parent.mkdir(parents=True, exist_ok=True)
    encode(ffmpeg, destination, math.ceil(times[-1][0] * FPS) / FPS + 1 / FPS, draw)


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('role', choices=POSE_TIMES)
    parser.add_argument('sheet', type=Path)
    parser.add_argument('assets', type=Path)
    parser.add_argument('output', type=Path)
    parser.add_argument('--ffmpeg', default='ffmpeg')
    parser.add_argument('--action', default='idle', choices=['idle', *REFUSAL_TIMES])
    args = parser.parse_args()
    pose_clip(args.role, args.sheet, args.assets, args.output, args.ffmpeg, args.action)
