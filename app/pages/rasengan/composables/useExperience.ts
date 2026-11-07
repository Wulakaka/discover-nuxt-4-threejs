import {OrbitControls} from "three-stdlib";
import {Inspector} from "three/addons/inspector/Inspector.js";
import {
  cos,
  deltaTime,
  Fn,
  instancedArray,
  instanceIndex,
  positionLocal,
  rotate,
  time,
  uniform,
  vec3,
} from "three/tsl";
import * as THREE from "three/webgpu";
import {randomSphericalPosition} from "@/utils/randomSphericalPosition";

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
  const velocitiesBuffer = instancedArray(count, "vec3");

  // Init compute
  const init = Fn(() => {
    const initialPosition = initialPositionsBuffer.element(instanceIndex);
    const position = positionsBuffer.element(instanceIndex);
    const velocity = velocitiesBuffer.element(instanceIndex);

    // initialPosition.assign(randomSphericalPosition(instanceIndex.mul(3), 1));

    velocity.assign(vec3(1, 0, 0));

    position.assign(initialPosition);
  })();

  const initCompute = init.compute(count);
  renderer.computeAsync(initCompute);

  // Update compute
  const update = Fn(() => {
    const position = positionsBuffer.element(instanceIndex);
    const velocity = velocitiesBuffer.element(instanceIndex);
    // velocity.x.assign(instanceIndex.add(time).cos());
    // velocity.z.assign(instanceIndex.add(time).sin());
    // velocity.assign(rotate(velocity, position));

    position.addAssign(velocity.mul(deltaTime));
  })();
  const updateCompute = update.compute(count);

  material.positionNode = Fn(() => {
    const position = positionsBuffer.element(instanceIndex);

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
