import { makeStonePiece } from '../../adapters/threejs/forms/stone-piece.js';
import { sceneIR } from './scene-ir.js';

const viewport = document.querySelector('#viewport');
const graybox = document.querySelector('#graybox');
const download = document.querySelector('#download');
const status = document.querySelector('#status');

function mount(THREE, ir) {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(ir.width, ir.height, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  viewport.replaceChildren(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', '冷蓝色台面上的岩石标本');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(ir.background);
  const camera = new THREE.PerspectiveCamera(ir.camera.fov, ir.width / ir.height, 0.1, 40);
  camera.position.set(...ir.camera.position);
  camera.lookAt(...ir.camera.target);

  const ground = new THREE.Mesh(new THREE.PlaneGeometry(100, 100),
    new THREE.MeshStandardMaterial({ color: ir.ground.color, roughness: 0.9 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = ir.ground.y;
  ground.receiveShadow = true;

  const subject = makeStonePiece(THREE, ir.subject.shape);
  subject.name = ir.subject.id;
  subject.position.set(...ir.subject.position);
  subject.position.y += subject.userData.groundOffset;
  subject.rotation.y = ir.subject.yaw;
  subject.castShadow = true;
  subject.receiveShadow = true;
  const stoneMaterial = subject.material;
  const neutral = new THREE.MeshStandardMaterial({ color: 0xbababa, roughness: 1, flatShading: true });

  const key = new THREE.DirectionalLight(ir.lights.key.color, ir.lights.key.intensity);
  key.position.set(...ir.lights.key.position);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, far: 16 });
  key.shadow.normalBias = 0.018;
  const backdrop = new THREE.PointLight(ir.lights.backdrop.color, ir.lights.backdrop.intensity);
  backdrop.position.set(...ir.lights.backdrop.position);
  scene.add(ground, subject, key, backdrop,
    new THREE.HemisphereLight(ir.lights.sky, ir.lights.bounce, ir.lights.fill));

  function render() {
    subject.material = graybox.checked ? neutral : stoneMaterial;
    renderer.render(scene, camera);
  }
  graybox.addEventListener('change', render);
  download.addEventListener('click', () => {
    const name = graybox.checked ? 'stone-graybox.png' : 'stone-study.png';
    render();
    renderer.domElement.toBlob(blob => {
      if (!blob) {
        status.textContent = '无法导出 PNG，请重新渲染后再试。';
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  });
  render();
  graybox.disabled = download.disabled = false;
  status.textContent = '已渲染';
}

try {
  const THREE = await import('/three.module.js');
  mount(THREE, sceneIR);
} catch (error) {
  status.textContent = '无法渲染。请检查 WebGL 和 Three.js 是否可用。';
  console.error(error);
}
