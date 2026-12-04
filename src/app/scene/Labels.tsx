import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { declutter, type Box } from './declutter';

export interface LabelInfo { sprite: THREE.Sprite; w: number; h: number; priority: number; centered: boolean }
export const labels = new Map<number, LabelInfo>();
const TITLE = 0.61; // height of the title text in world units at scale 1
const MIN_PX = 12;
const v = new THREE.Vector3();

/** Before each frame: keep labels big enough to read, then hide the ones that would overlap. */
export function LabelManager() {
  useFrame(({ camera, size }) => {
    camera.updateMatrixWorld();
    const cam = camera as THREE.PerspectiveCamera, tan = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), boxes: Box[] = [];
    for (const [id, l] of labels) {
      l.sprite.updateWorldMatrix(true, false);
      v.setFromMatrixPosition(l.sprite.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
      const dist = -v.z;
      if (dist < cam.near) { l.sprite.visible = false; continue; }
      const px = size.height / (2 * tan * dist), base = l.h > 0 ? l.sprite.userData.scale as number : 1;
      const k = base * Math.max(1, MIN_PX / (TITLE * base * px));
      l.sprite.scale.set(l.w * k, l.h * k, 1);
      const sx = size.width / 2 + v.x * px, sy = size.height / 2 - v.y * px, w = l.w * k * px, h = l.h * k * px;
      // The label background may touch its neighbour; only the text must stay clear.
      boxes.push({ id, x: sx - w / 2 + 5, y: l.centered ? sy - h / 2 : sy - h, w: w - 10, h, priority: l.priority, near: dist, shown: l.sprite.visible });
    }
    const show = declutter(boxes, size.width, size.height);
    for (const b of boxes) labels.get(b.id)!.sprite.visible = show.has(b.id);
  });
  return null;
}
