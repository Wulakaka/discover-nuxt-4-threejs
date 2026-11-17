import { OrbitControls } from "three-stdlib";
import { Inspector } from "three/addons/inspector/Inspector.js";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import {
  color,
  deltaTime,
  float,
  Fn,
  hash,
  instancedArray,
  instanceIndex,
  min,
  pass,
  positionLocal,
  rotate,
  TWO_PI,
  uniform,
  uv,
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

  /**
   * Post processing
   */
  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode();

  const bloomPass = bloom(scenePassColor);
  bloomPass.threshold.value = 0;
  bloomPass.strength.value = 0.25;

  renderPipeline.outputNode = scenePassColor.add(bloomPass);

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
  const count = 300;

  // Geometry
  const geometry = new THREE.SphereGeometry(
    1,
    10,
    1,
    Math.PI * 0.1,
    Math.PI * 0.8,
    Math.PI * 0.45,
    Math.PI * 0.1,
  );
  geometry.translate(0, 0, -1);

  // Material
  const material = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    wireframe: false,
    depthWrite: false,
  });

  // Uniforms
  const thickness = uniform(0.07);
  const radius = uniform(1.6);
  const timeScale = uniform(5);
  const _color = uniform(color("#429eff"));

  // Buffers
  const anglesBuffer = instancedArray(count, "float");

  // Init compute
  const initCompute = Fn(() => {
    const angle = anglesBuffer.element(instanceIndex);

    angle.addAssign(hash(instanceIndex).mul(TWO_PI));
  })().compute(count);

  renderer.computeAsync(initCompute);

  // Update compute
  const updateCompute = Fn(() => {
    const angle = anglesBuffer.element(instanceIndex);

    const step = hash(instanceIndex)
      .remapClamp(0.5, 1)
      .add(0.5)
      .mul(deltaTime.mul(timeScale));

    angle.addAssign(step);
  })().compute(count);

  material.positionNode = Fn(() => {
    const angle = anglesBuffer.element(instanceIndex);

    /**
     * 先在 xz 平面上实现旋转，再旋转此平面
     */
    const position = vec3(0, 0, 1).mul(radius);

    const rotation = vec3(0, angle, 0);

    // 基于自身旋转要放在前面
    // 旋转自身
    positionLocal.assign(rotate(positionLocal, rotation));

    // 偏移位置
    position.assign(rotate(position, rotation, "XYZ"));

    // Scale
    positionLocal.mulAssign(vec3(1, thickness, 1), radius);

    positionLocal.addAssign(position);

    // 旋转 xz 平面
    positionLocal.assign(
      rotate(
        positionLocal,
        vec3(
          hash(instanceIndex.add(234).mul(2)),
          hash(instanceIndex.add(567).mul(4)),
          hash(instanceIndex.add(345).mul(3)),
        ).mul(TWO_PI),
      ),
    );

    return positionLocal;
  })();

  const strength = Fn(() => {
    const xCenter = float(0.95);

    const left = uv().x.smoothstep(0, xCenter);
    const right = uv().x.smoothstep(1, xCenter);

    const mask = min(left, right).clamp();

    // const center = vec2(xCenter, 0.5);

    // mask.mulAssign(float(0.5).sub(uv().distance());

    return mask;
  });

  // material.maskNode = Fn(() => {
  //   const mask = strength();
  //   return mask.step(0.1);
  // })();

  material.colorNode = Fn(() => {
    const s = strength();

    return _color.mul(s).mul(2);
  })();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.count = count;
  scene.add(mesh);

  // Debug
  const gui = (renderer.inspector as unknown as Inspector).createParameters(
    "gui",
  );
  gui.add(thickness, "value", 0, 1, 0.01).name("thickness");
  gui.add(radius, "value", 0, 10, 0.01).name("radius");
  gui.add(timeScale, "value", 0, 20, 0.01).name("timeScale");
  gui.addColor(_color, "value").name("color");
  gui.add(material, "wireframe").name("wireframe");

  /**
   * Animate
   */
  function animate() {
    // Update controls
    controls.update();

    // Update compute
    renderer.compute(updateCompute);

    // Render
    renderPipeline.render();
  }

  function dispose() {
    controls.dispose();
    renderer.dispose();
  }

  return dispose;
}
