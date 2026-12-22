"""
Offline preparation of the About portrait (Phase 4, milestone 4B-2). Run once; the outputs are committed. Never shipped with the site.

    python tools/portrait/prepare.py <photo.png> <out_dir> <models_dir>

Input: the supplied 677 x 678 portrait, as is. Nothing about the face is generated, retouched or reshaped:
  1. Clean   - a 3 px median filter removes the baked-in mosaic speckle (the only filter applied to the face).
  2. Mask    - MediaPipe's selfie multiclass segmenter (hair, face skin, body skin, clothes) gives the person; its soft outer band is
               the zone where hair and shoulders dissolve into drifting matter.
  3. Depth   - MediaPipe Face Landmarker (478 landmarks with depth) gives the face relief; a rounded cap gives the hair volume and a
               shallow cylinder shapes the shoulders. 0..1 spans DEPTH_DESIGN_PX design px (about 40).
  4. Feature - eyes, brows, nose and lips from the landmarks: denser points, smaller sprites, no turbulence, formed last.
  5. Proof   - a sheet (photo, mask, depth, point preview) for the identity check.

Outputs (out_dir):
  portrait_colour.webp  1024 x 1024, the cleaned photo upscaled (Lanczos)
  portrait_data.png     1024 x 1024 RGB: R = inner distance (0 outside the person, rising to 1 about 14 source px inside; the low
                        values are the dissolve band), G = depth (0 far .. 1 near), B = feature weight
  portrait_meta.json    where the picture sits in the 1376 x 768 design frame, and the depth range
  proof_sheet.jpg       for review only (not shipped)

Requires: mediapipe, numpy, opencv (from mediapipe), Pillow, scipy. Models: face_landmarker.task and selfie_multiclass_256x256.tflite
from https://storage.googleapis.com/mediapipe-models/ (Apache 2.0).
"""
import json
import os
import sys

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mpt
from mediapipe.tasks.python import vision
from PIL import Image
from scipy.interpolate import griddata
from scipy.ndimage import distance_transform_edt, gaussian_filter

OUT = 1024
DEPTH_DESIGN_PX = 40
# Where the face sits in the design frame (blueprint section 2): eye line y 317, chin y 502, nose bridge x 387.
ANCHOR = {"eye_y": 317.0, "chin_y": 502.0, "bridge_x": 387.0}


def main(photo, out_dir, models):
    os.makedirs(out_dir, exist_ok=True)
    src = np.array(Image.open(photo).convert("RGB"))
    h, w = src.shape[:2]

    # 1. Clean
    clean = cv2.medianBlur(src, 3)

    mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=np.ascontiguousarray(clean))

    # 2. Mask (person = 1 - background confidence)
    seg_opts = vision.ImageSegmenterOptions(
        base_options=mpt.BaseOptions(model_asset_path=os.path.join(models, "selfie_multiclass_256x256.tflite")),
        output_confidence_masks=True, output_category_mask=True)
    with vision.ImageSegmenter.create_from_options(seg_opts) as seg:
        res = seg.segment(mp_image)
    conf = [m.numpy_view().astype(np.float32).reshape(h, w) for m in res.confidence_masks]
    background, hair, body_skin, face_skin, clothes = conf[0], conf[1], conf[2], conf[3], conf[4]
    person = np.clip(1.0 - background, 0, 1)
    person = gaussian_filter(person, 1.0)
    inside = person > 0.5
    # Keep only the largest connected region (the painted nebula can leave islands).
    n, lab = cv2.connectedComponents(inside.astype(np.uint8))
    if n > 2:
        sizes = [(lab == i).sum() for i in range(1, n)]
        inside = lab == (1 + int(np.argmax(sizes)))
    # The bottom edge of the photo is a crop, not a silhouette: the body continues below it.
    dist = distance_transform_edt(np.pad(inside, ((0, 40), (0, 0)), mode="edge"))[:h]
    inner = np.clip(dist / 14.0, 0, 1)

    # 3 and 4. Landmarks
    lm_opts = vision.FaceLandmarkerOptions(
        base_options=mpt.BaseOptions(model_asset_path=os.path.join(models, "face_landmarker.task")),
        output_face_blendshapes=False, num_faces=1)
    with vision.FaceLandmarker.create_from_options(lm_opts) as lm:
        r = lm.detect(mp_image)
    if not r.face_landmarks:
        raise SystemExit("No face found: the preparation stops (nothing is guessed).")
    pts = np.array([[p.x * w, p.y * h, p.z * w] for p in r.face_landmarks[0]], dtype=np.float64)

    def idx(conns):
        return sorted({c.start for c in conns} | {c.end for c in conns})

    C = vision.FaceLandmarksConnections
    oval = idx(C.FACE_LANDMARKS_FACE_OVAL)

    yy, xx = np.mgrid[0:h, 0:w].astype(np.float64)
    # Face relief: landmark z (negative = toward the camera), interpolated over the face; 0 at the oval.
    zface = -pts[:, 2]
    zface = zface - zface[oval].mean()
    face_relief = griddata(pts[:, :2], zface, (xx, yy), method="cubic")
    hull = cv2.convexHull(pts[oval, :2].astype(np.float32)).astype(np.int32)
    face_mask = np.zeros((h, w), np.uint8)
    cv2.fillConvexPoly(face_mask, hull, 1)
    face_relief = np.where(face_mask > 0, np.nan_to_num(face_relief), 0.0)
    face_relief = gaussian_filter(np.clip(face_relief, 0, None), 2.0)

    # Head geometry from the landmarks.
    eye_l = pts[idx(C.FACE_LANDMARKS_LEFT_EYE)].mean(0)
    eye_r = pts[idx(C.FACE_LANDMARKS_RIGHT_EYE)].mean(0)
    eye_y = (eye_l[1] + eye_r[1]) / 2
    chin = pts[152]
    bridge = pts[168]
    face_w = np.ptp(pts[oval, 0])
    head_cx = pts[oval, 0].mean()
    head_cy = pts[oval, 1].mean() - 0.12 * np.ptp(pts[oval, 1])

    # Hair cap: an ellipsoid around the head, so the hair has volume behind and around the face.
    rx, ry = face_w * 0.78, face_w * 0.78
    e = 1 - ((xx - head_cx) / rx) ** 2 - ((yy - head_cy) / ry) ** 2
    cap = np.sqrt(np.clip(e, 0, 1))
    # Shoulders: a shallow horizontal cylinder below the chin.
    # It starts at the chin with a soft ramp (no step), so the neck joins the head without a seam.
    ramp = np.clip((yy - chin[1] + 0.25 * face_w) / (0.5 * face_w), 0, 1)
    sh = np.clip(1 - ((xx - head_cx) / (w * 0.6)) ** 2, 0, 1) ** 0.5 * ramp

    # The broad volumes (cap, shoulders) are smoothed widely; the face relief keeps its detail.
    face_scale = face_relief.max() if face_relief.max() > 0 else 1.0
    broad = gaussian_filter(np.maximum(0.55 * cap, 0.25 * sh), 8.0)
    depth = broad + 0.45 * gaussian_filter(face_relief / face_scale, 1.5) * gaussian_filter(face_mask.astype(np.float64), 4.0)
    depth = np.clip(depth / max(depth.max(), 1e-6), 0, 1) * (dist > 0)

    # Feature map: eyes, brows, nose and lips, slightly widened and softened.
    feat = np.zeros((h, w), np.float32)
    for group, grow in ((C.FACE_LANDMARKS_LEFT_EYE, 5), (C.FACE_LANDMARKS_RIGHT_EYE, 5), (C.FACE_LANDMARKS_LEFT_EYEBROW, 4),
                        (C.FACE_LANDMARKS_RIGHT_EYEBROW, 4), (C.FACE_LANDMARKS_LIPS, 4), (C.FACE_LANDMARKS_NOSE, 3),
                        (C.FACE_LANDMARKS_LEFT_IRIS, 4), (C.FACE_LANDMARKS_RIGHT_IRIS, 4)):
        p = pts[idx(group), :2].astype(np.float32)
        poly = np.zeros((h, w), np.uint8)
        cv2.fillConvexPoly(poly, cv2.convexHull(p).astype(np.int32), 1)
        poly = cv2.dilate(poly, np.ones((grow * 2 + 1, grow * 2 + 1), np.uint8))
        feat = np.maximum(feat, poly.astype(np.float32))
    feat = gaussian_filter(feat, 3.0)
    feat = np.clip(feat / max(feat.max(), 1e-6), 0, 1) * (dist > 0)

    # Outputs at 1024 x 1024 (the source is very nearly square; it is stretched by < 0.2%).
    colour = Image.fromarray(clean).resize((OUT, OUT), Image.LANCZOS)
    colour.save(os.path.join(out_dir, "portrait_colour.webp"), quality=90, method=6)

    def up(a):
        return np.array(Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).resize((OUT, OUT), Image.BILINEAR))

    data = np.dstack([up(inner), up(depth), up(feat)])
    Image.fromarray(data).save(os.path.join(out_dir, "portrait_data.png"), optimize=True)

    scale = (ANCHOR["chin_y"] - ANCHOR["eye_y"]) / (chin[1] - eye_y)
    meta = {
        "source": {"width": w, "height": h},
        "designPerSourcePx": scale,
        # Design position of the photo's top-left corner, and its size in design px.
        "origin": [ANCHOR["bridge_x"] - bridge[0] * scale, ANCHOR["eye_y"] - eye_y * scale],
        "size": [w * scale, h * scale],
        "depthDesignPx": DEPTH_DESIGN_PX,
        "innerDistanceSourcePx": 14,
        "landmarks": {"eyeY": eye_y, "chinY": float(chin[1]), "bridgeX": float(bridge[0]), "faceWidth": float(face_w)},
        "personPixels": int(inside.sum()),
    }
    with open(os.path.join(out_dir, "portrait_meta.json"), "w") as f:
        json.dump(meta, f, indent=1)

    proof(clean, inside, inner, depth, feat, os.path.join(out_dir, "proof_sheet.jpg"))
    print(json.dumps(meta, indent=1))


def proof(clean, inside, inner, depth, feat, path):
    """Photo | mask over photo | depth and features | point preview (jittered grid, the runtime's density rule, plain dots)."""
    h, w = clean.shape[:2]
    rng = np.random.default_rng(7)
    over = clean.copy()
    edge = (inner > 0) & (inner < 0.5)
    over[~inside] = (over[~inside] * 0.25).astype(np.uint8)
    over[edge] = (0.5 * over[edge] + 0.5 * np.array([255, 140, 40])).astype(np.uint8)
    dv = np.dstack([depth * 255, depth * 200 + feat * 55, feat * 255]).astype(np.uint8)
    # Point preview at 2x: step 1.25 px in feature areas, 1.5 elsewhere, thinning in the dissolve band.
    S = 2
    canvas = np.zeros((h * S, w * S, 3), np.float32)
    count = 0
    for step, sel in ((1.5, lambda f: f < 0.5), (1.25, lambda f: f >= 0.5)):
        gy, gx = np.mgrid[0:h:step, 0:w:step]
        x = (gx + rng.uniform(0, step, gx.shape)).ravel()
        y = (gy + rng.uniform(0, step, gy.shape)).ravel()
        xi = np.clip(x.astype(int), 0, w - 1)
        yi = np.clip(y.astype(int), 0, h - 1)
        keep = sel(feat[yi, xi]) & (inner[yi, xi] > rng.uniform(0, 0.6, xi.shape))
        xi, yi, x, y = xi[keep], yi[keep], x[keep], y[keep]
        count += keep.sum()
        cx = np.clip((x * S).astype(int), 0, w * S - 1)
        cy = np.clip((y * S).astype(int), 0, h * S - 1)
        canvas[cy, cx] = clean[yi, xi]
    canvas = cv2.GaussianBlur(canvas, (0, 0), 0.6) * 4.0
    pv = cv2.resize(np.clip(canvas, 0, 255).astype(np.uint8), (w, h), interpolation=cv2.INTER_AREA)
    sheet = np.concatenate([clean, over, dv, pv], axis=1)
    img = Image.fromarray(sheet)
    from PIL import ImageDraw
    d = ImageDraw.Draw(img)
    for i, t in enumerate(["cleaned photo", "person mask (orange = dissolve band)", "depth (warm) and features (blue)", f"point preview, {count:,} points"]):
        d.text((i * w + 10, 10), t, fill=(255, 255, 255))
    img.save(path, quality=88)


if __name__ == "__main__":
    main(*sys.argv[1:4])
