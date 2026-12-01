import {
  CCDIKHelper,
  CCDIKSolver,
} from "three/addons/animation/CCDIKSolver.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { Inspector } from "three/addons/inspector/Inspector.js";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as THREE from "three/webgpu";

export function useExperience(ref: Ref<HTMLCanvasElement | null>) {
  let disposeFn: (() => void) | null = null;
  whenever(ref, async (canvas) => {
    disposeFn = await setup(canvas);
  });

  onBeforeUnmount(() => {
    disposeFn?.();
  });
}

async function setup(canvas: HTMLCanvasElement) {
  const dracoLoader = new DRACOLoader();
  dracoLoader.setDecoderPath("/draco/");
  const gltfLoader = new GLTFLoader();
  gltfLoader.setDRACOLoader(dracoLoader);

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

  camera.position.set(10, 0, 10);
  scene.add(camera);

  // Controls
  const orbitControls = new OrbitControls(camera, canvas);
  orbitControls.enableDamping = true;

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
   * Light
   */
  const ambientLight = new THREE.AmbientLight("white", 2);
  scene.add(ambientLight);
  const directionalLight = new THREE.DirectionalLight("white", 4);
  directionalLight.position.set(7, 8, 9);
  scene.add(directionalLight);

  /**
   * Model
   */

  const gltf = await gltfLoader.loadAsync("/models/gltf/grab.glb");

  const model = gltf.scene!;

  const OOI = {
    claw_l: model.getObjectByName("claw_l"),
    claw_r: model.getObjectByName("claw_r"),
    connector_l: model.getObjectByName("connector_l"),
    connector_r: model.getObjectByName("connector_r"),
    mid: model.getObjectByName("mid"),
  };

  const B = {
    cL: model.getObjectByName("bone_c_l") as THREE.Bone,
    clawL: model.getObjectByName("bone_claw_l") as THREE.Bone,
    endL: model.getObjectByName("bone_end_l") as THREE.Bone,
    cR: model.getObjectByName("bone_c_r") as THREE.Bone,
    clawR: model.getObjectByName("bone_claw_r") as THREE.Bone,
    endR: model.getObjectByName("bone_end_r") as THREE.Bone,
    target: model.getObjectByName("target") as THREE.Bone,
  };

  B.cL.attach(OOI.connector_l!);
  B.clawL.attach(OOI.claw_l!);
  B.cR.attach(OOI.connector_r!);
  B.clawR.attach(OOI.claw_r!);
  B.target.attach(OOI.mid!);

  scene.add(gltf.scene);

  gltf.scene.updateMatrixWorld(true);

  // 索引 = 你在数组里的下标，与 glTF joints 顺序无关
  const bones = [B.cL, B.clawL, B.endL, B.cR, B.clawR, B.endR, B.target];
  const rig = new THREE.SkinnedMesh(new THREE.BufferGeometry());
  rig.bind(new THREE.Skeleton(bones));
  rig.visible = false;
  scene.add(rig);

  const iks = [
    {
      target: 6,
      effector: 2,
      limitation: 2,
      links: [
        {
          index: 1,
          // rotationMin: new THREE.Vector3(1, 0, 0),
          // rotationMax: new THREE.Vector3(2.6, Math.PI, Math.PI),
        },
        {
          index: 0,
          // rotationMin: new THREE.Vector3(2.5, 0, 0),
          // rotationMax: new THREE.Vector3(2.7, Math.PI, Math.PI),
        },
      ],
    }, // 左
    {
      target: 6,
      effector: 5,
      links: [
        {
          index: 4,
          // rotationMin: new THREE.Vector3(-2.6, 0, 0),
          // rotationMax: new THREE.Vector3(-1, Math.PI, Math.PI),
        },
        {
          index: 3,
          // rotationMin: new THREE.Vector3(-2.7, 0, 0),
          // rotationMax: new THREE.Vector3(-2.5, Math.PI, Math.PI),
        },
      ],
    }, // 右
  ];
  const solver = new CCDIKSolver(rig, iks);
  scene.add(new CCDIKHelper(rig, iks, 0.02));

  /**
   * Helper
   */
  const transformControls = new TransformControls(camera, renderer.domElement);
  // transformControls.size = 0.75;
  transformControls.showX = false;
  transformControls.space = "world";
  transformControls.attach(B.target!);
  scene.add(transformControls.getHelper());

  transformControls.addEventListener(
    "mouseDown",
    () => (orbitControls.enabled = false),
  );
  transformControls.addEventListener(
    "mouseUp",
    () => (orbitControls.enabled = true),
  );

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
  renderer.setAnimationLoop(animate);
  /**
   * Animate
   */
  function animate() {
    // Update controls
    orbitControls.update();

    // Update solver
    solver.update();

    // Render
    renderer.render(scene, camera);
  }

  function dispose() {
    orbitControls.dispose();
    renderer.dispose();
  }

  return dispose;
}
