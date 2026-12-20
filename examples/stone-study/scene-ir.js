export const sceneIR = {
  schemaVersion: 1,
  width: 768,
  height: 480,
  background: 0x708a9b,
  ground: { y: 0, color: 0x25445b },
  camera: { position: [3.1, 2.5, 4.5], target: [0, 0.59, 0], fov: 30 },
  subject: {
    id: 'stone-specimen',
    position: [0, 0, 0],
    yaw: -0.28,
    shape: { kind: 'boulder', size: [2.45, 1.3, 1.6], seed: 23, weathering: 0.3, lod: 'near' },
  },
  lights: {
    sky: 0xddeeff,
    bounce: 0x786457,
    fill: 1.65,
    key: { position: [-3, 5, 4], color: 0xffe2bd, intensity: 3.3 },
    backdrop: { position: [-2.5, 1.7, -1.2], color: 0xb5d8ff, intensity: 92 },
  },
};
