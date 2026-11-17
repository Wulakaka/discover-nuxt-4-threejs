import { OrbitControls } from "three-stdlib";
import { Inspector } from "three/addons/inspector/Inspector.js";
import { bloom } from "three/examples/jsm/tsl/display/BloomNode.js";
import {
  add,
  cameraPosition,
  color,
  deltaTime,
  dot,
  float,
  Fn,
  hash,
  instancedArray,
  instanceIndex,
  max,
  min,
  normalLocal,
  normalView,
  normalWorld,
  pass,
  PI,
  positionLocal,
  rotate,
  TWO_PI,
  uniform,
  uv,
  vec3,
  vec4,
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
  const inspector = new Inspector();
  renderer.inspector = inspector as THREE.InspectorBase;

  /**
   * Post processing
   */
  // Uniforms
  const bloomThreshold = uniform(0.1);
  const bloomStrength = uniform(0.25);

  const renderPipeline = new THREE.RenderPipeline(renderer);
  const scenePass = pass(scene, camera);
  const scenePassColor = scenePass.getTextureNode();

  const bloomPass = bloom(scenePassColor);
  bloomPass.threshold = bloomThreshold;
  bloomPass.strength = bloomStrength;

  renderPipeline.outputNode = scenePassColor.add(bloomPass);

  renderer.setAnimationLoop(animate);

  // Debug
  const bloomGui = inspector.createParameters("bloom");
  bloomGui.add(bloomThreshold, "value", 0, 2, 0.1).name("threshold");
  bloomGui.add(bloomStrength, "value", 0, 2, 0.1).name("strength");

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
  const thickness = uniform(0.01);
  const radius = uniform(1.6);
  const timeScale = uniform(5);
  const ballColor = uniform(color("#429eff"));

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

    const radiusStrength = hash(instanceIndex.mul(2).add(45))
      .mul(PI)
      .cos()
      .smoothstep(0, 1)
      .mul(0.9)
      .add(0.1);

    const finalRadius = radius.mul(radiusStrength);

    /**
     * 先在 xz 平面上实现旋转，再旋转此平面
     */
    const position = vec3(0, 0, 1).mul(finalRadius);

    const rotation = vec3(0, angle, 0);

    // 基于自身旋转要放在前面
    // 旋转自身
    positionLocal.assign(rotate(positionLocal, rotation));

    // 偏移位置
    position.assign(rotate(position, rotation, "XYZ"));

    // Scale
    positionLocal.mulAssign(vec3(1, thickness, 1), finalRadius);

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

  material.colorNode = Fn(() => {
    const s = strength();

    return ballColor.mul(s).mul(2);
  })();

  const mesh = new THREE.Mesh(geometry, material);
  mesh.count = count;
  scene.add(mesh);

  // Debug
  const gui = inspector.createParameters("ball");
  gui.add(thickness, "value", 0, 1, 0.01).name("thickness");
  gui.add(radius, "value", 0, 10, 0.01).name("radius");
  gui.add(timeScale, "value", 0, 20, 0.01).name("timeScale");
  gui.addColor(ballColor, "value").name("color");
  gui.add(material, "wireframe").name("wireframe");

  /**
   * Shell
   */
  {
    // Geometry
    const geometry = new THREE.SphereGeometry(1);

    // Material
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    // Uniforms
    const edgeStrength = uniform(5);
    const centerStrength = uniform(2);

    // Position
    material.positionNode = Fn(() => {
      positionLocal.mulAssign(radius.mul(1.01));

      return positionLocal;
    })();

    // Color
    material.colorNode = Fn(() => {
      const dotStrength = dot(normalLocal, cameraPosition.normalize());

      const edgeAlpha = dotStrength
        .clamp()
        .oneMinus()
        .mul(1.2)
        .pow3()
        .mul(edgeStrength);

      const centerAlpha = dotStrength

        .pow4()
        .mul(2)
        .sub(1)
        .max(0)
        .mul(centerStrength);

      const alpha = max(edgeAlpha, centerAlpha);

      return vec4(ballColor.rgb, alpha);
    })();

    // Mesh
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    // Debug
    const gui = inspector.createParameters("shell");
    gui.add(edgeStrength, "value", 0, 10, 0.1).name("edgeStrength");
    gui.add(centerStrength, "value", 0, 10, 0.1).name("centerStrength");
  }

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
