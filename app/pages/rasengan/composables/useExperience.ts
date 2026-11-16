import {OrbitControls} from "three-stdlib";
import {Inspector} from "three/addons/inspector/Inspector.js";
import {
  cos,
  Fn,
  hash,
  instancedArray,
  instanceIndex,
  positionLocal,
  rotate,
  sin,
  time,
  TWO_PI,
  uniform,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";

export function useExperience(ref: Ref<HTMLCanvasElement | null>) {
  let disposeFn: (() => void) | null = null;
  whenever(ref, (canvas) => {
    disposeFn = setup(canvas);
  });

  onBeforeUnmount(() => {
    disposeFn?.();
  });
}

function setup(canvas: HTMLCanvasElement) {
  // Scene
  const scene = new THREE.Scene();

  /**
   * Sizes
   */
  const sizes = {
    width: window.innerWidth,
    height: window.innerHeight,
  };

  /**
   * Camera
   */
  // Base camera
  const camera = new THREE.PerspectiveCamera(
    35,
    sizes.width / sizes.height,
    1,
    30,
  );

  camera.position.set(0, 0, 10);
  scene.add(camera);

  // Controls
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;

  /**
   * Renderer
   */
  const renderer = new THREE.WebGPURenderer({
    canvas: canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setSize(sizes.width, sizes.height);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.inspector = new Inspector() as unknown as THREE.InspectorBase;

  renderer.setAnimationLoop(animate);

  window.addEventListener("resize", () => {
    // Update sizes
    sizes.width = window.innerWidth;
    sizes.height = window.innerHeight;

    // Update camera
    camera.aspect = sizes.width / sizes.height;
    camera.updateProjectionMatrix();

    // Update renderer
    renderer.setSize(sizes.width, sizes.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  });

  // Setup
  const count = 100;

  // Geometry
  const geometry = new THREE.SphereGeometry(
    1,
    3,
    3,
    Math.PI * 0.4,
    Math.PI * 0.2,
    Math.PI * 0.4,
    Math.PI * 0.2,
  );
  geometry.translate(0, 0, -1);

  // Material
  const material = new THREE.MeshBasicNodeMaterial({
    wireframe: true,
  });

  // Uniforms
  const scale = uniform(0.3);
  const radius = uniform(1);

  // Buffers
  const initialPositionsBuffer = instancedArray(count, "vec3");
  const positionsBuffer = instancedArray(count, "vec3");
  const rotationsBuffer = instancedArray(count, "vec3");

  // Init compute
  const init = Fn(() => {
    const initialPosition = initialPositionsBuffer.element(instanceIndex);
    const position = positionsBuffer.element(instanceIndex);
    const rotation = rotationsBuffer.element(instanceIndex);

    initialPosition.assign(vec3(1, 0, 0));

    rotation.assign(
      vec3(
        hash(instanceIndex.add(345).mul(3)).mul(TWO_PI),
        hash(instanceIndex).mul(TWO_PI),
        hash(instanceIndex.add(123).mul(2)).mul(TWO_PI),
      ),
    );

    position.assign(initialPosition);
  })();

  const initCompute = init.compute(count);
  renderer.computeAsync(initCompute);

  // Update compute
  const update = Fn(() => {
    const position = positionsBuffer.element(instanceIndex);
    const rotation = rotationsBuffer.element(instanceIndex);

    const angle = time.mul(1);
    const x = sin(angle);
    const z = cos(angle);

    position.assign(rotate(vec3(x, 0, z), rotation));
  })();
  const updateCompute = update.compute(count);

  material.positionNode = Fn(() => {
    const position = positionsBuffer.element(instanceIndex);

    // const rotation = position.zyx.mul(PI);

    // positionLocal.assign(rotate(positionLocal, rotation));

    // Scale
    positionLocal.mulAssign(scale);

    positionLocal.addAssign(position.mul(radius));
    return positionLocal;
  })();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.count = count;
  scene.add(mesh);

  // Debug
  const gui = (renderer.inspector as unknown as Inspector).createParameters(
    "gui",
  );
  gui.add(scale, "value", 0, 1, 0.01).name("scale");
  gui.add(radius, "value", 0, 10, 0.01).name("radius");

  /**
   * Animate
   */
  function animate() {
    // Update controls
    controls.update();

    // Compute
    renderer.compute(updateCompute);

    // Render
    renderer.render(scene, camera);
  }

  function dispose() {
    controls.dispose();
    renderer.dispose();
  }

  return dispose;
}
