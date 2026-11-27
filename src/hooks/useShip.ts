import {
  createVNode,
  inject,
  nextTick,
  onMounted,
  reactive,
  ref,
  render,
  type Ref,
} from "vue";
import * as THREE from "three";
import { CSS2DObject } from "three/examples/jsm/renderers/CSS2DRenderer.js";
import { useThree } from "./useThree";
import WidgetLabel from "@/components/WidgetLabel.vue";
import ContainerInfoLabel from "@/components/ContainerInfoLabel.vue";

const SHIP_ROTATION_Y = Math.PI / 2 + Math.PI / 4;
const SHIP_SPEED = 12;
const CAMERA_FOLLOW_SPEED = 1.5;
const WATER_LEVEL = -40;
const SURFACE_EFFECT_LEVEL = WATER_LEVEL + 0.35;
const WEATHER = {
  rainIntensity: 0.8,
  windDirection: new THREE.Vector3(0.45, 0, 0.2).normalize(),
  windSpeed: 8,
  fogDensity: 0.00055,
} as const;

const CONFIG = {
  WATER: `${import.meta.env.VITE_API_DOMAIN}/textures/waternormals.jpg`,
  HDR: `${import.meta.env.VITE_API_DOMAIN}/hdrs/autumn_field_puresky_1k.exr`,
  SHIP: `${import.meta.env.VITE_API_DOMAIN}/models/small_cargo_ship.glb`,
} as const;

export function useShip() {
  const events = inject<{ selectedContainer?: Ref<string | null> }>(
    "events",
    {}
  );
  const {
    container,
    scene,
    camera,
    outlinePass,
    ocontrol,
    TWEEN,
    loadGltf,
    loadEXR,
    loadWater,
    loadCSS2DByVue,
    addModelPick,
    renderMixins,
    transitionAnimation,
  } = useThree();

  const loading = reactive({
    total: 3, // 全部
    loaded: 0, // 已加载
    isLoading: true, // 执行状态
  });

  const models = {
    water: null as THREE.Mesh | null,
    ship: null as THREE.Group | null,
    shipModel: null as THREE.Group | null,
    wake: null as THREE.Mesh | null,
    waterlineFoam: null as THREE.Mesh | null,
    edgeFoam: null as THREE.Mesh | null,
    waterOccluder: null as THREE.Mesh | null,
    rain: null as THREE.Points | null,
    containerInfo: null as CSS2DObject | null,
  };

  const shipForward = new THREE.Vector3(-1, 0, 0)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), SHIP_ROTATION_Y)
    .normalize();
  const cameraOffset = new THREE.Vector3();
  let isSailing = false;

  const boostrap = async () => {
    await loadExrEnv();
    await loadWaterEnv();
    await loadShipModel();
    loadWaterOccluder();
    loadWeather();
    loadWaterlineFoam();
    loadWake();
    loadLabels();
    addModelPick(models.shipModel!, (intersects) => {
      if (intersects.length > 0) {
        const obj = findSelectableCargoMesh(intersects[0].object);
        // current.value = obj.name;
        outlinePass.value!.selectedObjects = obj ? [obj] : [];
        if (obj && events.selectedContainer) {
          events.selectedContainer.value = obj.name;
        }
        if (obj) {
          showContainerInfo(obj, intersects[0].point);
        } else {
          clearContainerInfo();
        }
      } else {
        // current.value = "";
        outlinePass.value!.selectedObjects = [];
        if (events.selectedContainer) events.selectedContainer.value = null;
        clearContainerInfo();
      }
    });
    // 镜头移动
    // -420, 150, 120;
    transitionAnimation({
      from: camera.value!.position,
      to: { x: -504, y: 180, z: 144 },
      duration: 2_000,
      easing: TWEEN.Easing.Quintic.InOut,
      onUpdate: ({ x, y, z }: any) => {
        camera.value!.position.set(x, y, z);
        ocontrol.value?.update();
      },
      onComplete() {
        cameraOffset.copy(camera.value!.position).sub(models.ship!.position);
        ocontrol.value!.target.copy(models.ship!.position);
        ocontrol.value!.update();
        isSailing = true;
      },
    }).start();
  };

  const findSelectableCargoMesh = (object: THREE.Object3D) => {
    if (object instanceof THREE.Mesh && object.name.startsWith("货物-")) {
      return object;
    }

    let mesh: THREE.Mesh | null = null;
    object.traverse((child) => {
      if (
        !mesh &&
        child instanceof THREE.Mesh &&
        child.name.startsWith("货物-")
      ) {
        mesh = child;
      }
    });
    return mesh;
  };

  const showContainerInfo = (container: THREE.Mesh, point: THREE.Vector3) => {
    const ship = models.ship!;
    clearContainerInfo();
    const data = getContainerData(container.name);

    const element = document.createElement("div");
    render(createVNode(ContainerInfoLabel, { data }), element);

    const label = new CSS2DObject(element);
    label.position.copy(ship.worldToLocal(point.clone()));
    label.position.y += 28;
    label.center.set(0, 1);
    label.renderOrder = 10;
    ship.add(label);
    models.containerInfo = label;
  };

  const clearContainerInfo = () => {
    if (!models.containerInfo) return;
    models.containerInfo.removeFromParent();
    const element = models.containerInfo.element;
    render(null, element);
    element.remove();
    models.containerInfo = null;
  };

  const getContainerCargo = (name: string) => {
    const cargo = ["冷冻水产品", "电子设备", "纺织品", "汽车零件"];
    const index = Number(name.replace("货物-", "")) || 1;
    return cargo[(index - 1) % cargo.length];
  };

  const getContainerData = (name: string) => {
    const index = Number(name.replace("货物-", "")) || 1;
    const refrigerated = index % 4 === 1;
    return {
      id: `MSCU-${String(2389400 + index).padStart(7, "0")}`,
      cargoType: refrigerated ? "冷藏货物" : "普通货物",
      cargoName: getContainerCargo(name),
      origin: index % 2 ? "鹿特丹港" : "上海港",
      destination: index % 2 ? "汉堡港" : "新加坡港",
      weight: (12.8 + (index % 9) * 0.73).toFixed(1),
      temperature: refrigerated ? "-18.4" : "22.6",
      humidity: refrigerated ? "68" : "54",
      doorStatus: "正常",
      vibration: index % 7 === 0 ? "轻微" : "正常",
      status: "运输中",
      riskLevel: index % 7 === 0 ? "关注" : "低",
    };
  };

  const loadExrEnv = () => {
    return loadEXR(CONFIG.HDR).then(
      ({ exrCubeRenderTarget, exrBackground }) => {
        loading.loaded += 1;
        scene.value!.background = exrBackground;
        scene.value!.environment = exrCubeRenderTarget.texture;
      }
    );
  };

  const loadWaterEnv = () => {
    return loadWater({
      texture: CONFIG.WATER,
      width: 1000 * 100,
      height: 1000 * 100,
    }).then((water) => {
      models.water = water;
      models.water.rotation.x = -Math.PI * 0.5;
      models.water.position.y = WATER_LEVEL;
      models.water.renderOrder = -1;
      scene.value!.add(models.water);
      loading.loaded += 1;
    });
  };

  const loadWeather = () => {
    scene.value!.fog = new THREE.FogExp2(0x8ca7b8, WEATHER.fogDensity);

    const count = Math.floor(900 * WEATHER.rainIntensity);
    const positions = new Float32Array(count * 3);
    const velocities = new Float32Array(count);
    const halfWidth = 360;
    const height = 300;
    const depth = 300;

    for (let index = 0; index < count; index += 1) {
      const offset = index * 3;
      positions[offset] = (Math.random() - 0.5) * halfWidth * 2;
      positions[offset + 1] = Math.random() * height + 20;
      positions[offset + 2] = (Math.random() - 0.5) * depth * 2;
      velocities[index] = 75 + Math.random() * 45;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: 0xc9e8ff,
      size: 1.6,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
      sizeAttenuation: true,
    });

    models.rain = new THREE.Points(geometry, material);
    models.rain.renderOrder = 3;
    scene.value!.add(models.rain);

    renderMixins.set(models.rain, (delta) => {
      const position = geometry.getAttribute(
        "position"
      ) as THREE.BufferAttribute;
      const rainPositions = position.array as Float32Array;
      const center = models.ship?.position ?? new THREE.Vector3();

      for (let index = 0; index < count; index += 1) {
        const offset = index * 3;
        rainPositions[offset + 1] -= velocities[index] * delta;
        rainPositions[offset] +=
          WEATHER.windDirection.x * WEATHER.windSpeed * delta;
        rainPositions[offset + 2] +=
          WEATHER.windDirection.z * WEATHER.windSpeed * delta;

        if (rainPositions[offset + 1] < 0) {
          rainPositions[offset + 1] = height + 20;
          rainPositions[offset] =
            center.x + (Math.random() - 0.5) * halfWidth * 2;
          rainPositions[offset + 2] =
            center.z + (Math.random() - 0.5) * depth * 2;
        }

        if (Math.abs(rainPositions[offset] - center.x) > halfWidth) {
          rainPositions[offset] =
            center.x - Math.sign(rainPositions[offset] - center.x) * halfWidth;
        }
        if (Math.abs(rainPositions[offset + 2] - center.z) > depth) {
          rainPositions[offset + 2] =
            center.z - Math.sign(rainPositions[offset + 2] - center.z) * depth;
        }
      }

      position.needsUpdate = true;
      models.rain!.position.y = 0;
    });
  };

  const loadWaterOccluder = () => {
    const halfLength = 176;
    const halfWidth = 32;
    const bowLength = 38;
    const shape = new THREE.Shape();
    shape.moveTo(-halfLength, -halfWidth * 0.72);
    shape.lineTo(halfLength - bowLength, -halfWidth);
    shape.quadraticCurveTo(halfLength, -halfWidth * 0.5, halfLength, 0);
    shape.quadraticCurveTo(
      halfLength,
      halfWidth * 0.5,
      halfLength - bowLength,
      halfWidth
    );
    shape.lineTo(-halfLength, halfWidth * 0.72);
    shape.quadraticCurveTo(-halfLength - 12, 0, -halfLength, -halfWidth * 0.72);

    const geometry = new THREE.ShapeGeometry(shape);
    geometry.rotateX(-Math.PI * 0.5);
    const material = new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
    });

    models.waterOccluder = new THREE.Mesh(geometry, material);
    models.waterOccluder.rotation.y = SHIP_ROTATION_Y;
    models.waterOccluder.position.copy(models.ship!.position);
    models.waterOccluder.position.y = WATER_LEVEL + 0.08;
    models.waterOccluder.renderOrder = -2;
    scene.value!.add(models.waterOccluder);

    renderMixins.set(models.waterOccluder, () => {
      models.waterOccluder!.position.x = models.ship!.position.x;
      models.waterOccluder!.position.z = models.ship!.position.z;
    });
  };

  const loadWaterlineFoam = () => {
    const geometry = new THREE.PlaneGeometry(360, 95, 1, 1);
    geometry.rotateX(-Math.PI * 0.5);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec2 vUv;

        float noise(vec2 point) {
          return fract(sin(dot(point, vec2(12.9898, 78.233))) * 43758.5453);
        }

        void main() {
          vec2 centered = vUv - 0.5;
          float alongHull = abs(centered.x) * 2.0;
          float fromHull = abs(centered.y) * 2.0;
          float hullEdge = 0.30 + 0.17 * smoothstep(0.2, 1.0, alongHull);
          float band = 1.0 - smoothstep(0.015, 0.22, abs(fromHull - hullEdge));
          float endFade = 1.0 - smoothstep(0.82, 1.0, alongHull);
          float bowSwell = smoothstep(0.0, 0.22, alongHull);
          float wave = 0.68 + 0.32 * sin(vUv.x * 58.0 - time * 2.4);
          float grain = 0.78 + 0.22 * noise(floor(vUv * vec2(80.0, 32.0)));
          float alpha = band * endFade * (0.8 + bowSwell * 0.2) * wave * grain * 0.62;

          if (alpha < 0.01) discard;
          gl_FragColor = vec4(vec3(0.9, 0.96, 1.0), alpha);
        }
      `,
    });

    models.waterlineFoam = new THREE.Mesh(geometry, material);
    models.waterlineFoam.rotation.y = SHIP_ROTATION_Y;
    models.waterlineFoam.position.copy(models.ship!.position);
    models.waterlineFoam.position.y = SURFACE_EFFECT_LEVEL;
    models.waterlineFoam.renderOrder = 1;
    scene.value!.add(models.waterlineFoam);

    renderMixins.set(models.waterlineFoam, (delta) => {
      material.uniforms.time.value += delta;
      models.waterlineFoam!.position.x = models.ship!.position.x;
      models.waterlineFoam!.position.z = models.ship!.position.z;
    });

    loadEdgeFoam();
  };

  const loadEdgeFoam = () => {
    const geometry = new THREE.PlaneGeometry(350, 105, 1, 1);
    geometry.rotateX(-Math.PI * 0.5);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec2 vUv;

        float noise(vec2 point) {
          return fract(sin(dot(point, vec2(12.9898, 78.233))) * 43758.5453);
        }

        void main() {
          float alongHull = abs(vUv.x - 0.5) * 2.0;
          float fromHull = abs(vUv.y - 0.5) * 2.0;
          float edge = 0.39 + 0.13 * smoothstep(0.1, 1.0, alongHull);
          float fragments = 1.0 - smoothstep(0.035, 0.12,
            abs(fromHull - edge + sin(vUv.x * 70.0 + time * 2.8) * 0.035));
          float spray = smoothstep(0.55, 0.95, alongHull);
          float broken = 0.58 + 0.42 * sin(vUv.x * 110.0 - time * 4.0);
          float grain = 0.7 + 0.3 * noise(floor(vUv * vec2(120.0, 40.0)));
          float alpha = fragments * (0.6 + spray * 0.4) * broken * grain * 0.5;

          if (alpha < 0.018) discard;
          gl_FragColor = vec4(0.96, 0.99, 1.0, alpha);
        }
      `,
    });

    models.edgeFoam = new THREE.Mesh(geometry, material);
    models.edgeFoam.rotation.y = SHIP_ROTATION_Y;
    models.edgeFoam.position.copy(models.ship!.position);
    models.edgeFoam.position.y = SURFACE_EFFECT_LEVEL + 0.16;
    models.edgeFoam.renderOrder = 1;
    scene.value!.add(models.edgeFoam);

    renderMixins.set(models.edgeFoam, (delta) => {
      material.uniforms.time.value += delta;
      models.edgeFoam!.position.x = models.ship!.position.x;
      models.edgeFoam!.position.z = models.ship!.position.z;
    });
  };

  const loadWake = () => {
    const geometry = new THREE.PlaneGeometry(420, 180, 1, 1);
    geometry.rotateX(-Math.PI * 0.5);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      uniforms: {
        time: { value: 0 },
      },
      vertexShader: `
        varying vec2 vUv;

        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float time;
        varying vec2 vUv;

        float random(vec2 point) {
          return fract(sin(dot(point, vec2(12.9898, 78.233))) * 43758.5453);
        }

        void main() {
          float distanceBehind = vUv.x;
          float distanceFromCenter = abs(vUv.y - 0.5) * 2.0;
          float wakeWidth = mix(0.06, 0.92, distanceBehind);
          float edge = 1.0 - smoothstep(0.035, 0.12, abs(distanceFromCenter - wakeWidth));
          float center = (1.0 - smoothstep(0.02, 0.28, distanceFromCenter))
            * (1.0 - distanceBehind);
          float ripple = 0.65 + 0.35 * sin(distanceBehind * 90.0 - time * 5.0
            + distanceFromCenter * 18.0);
          float noise = 0.7 + random(floor(vUv * vec2(90.0, 45.0))) * 0.3;
          float fade = smoothstep(0.0, 0.05, distanceBehind)
            * (1.0 - smoothstep(0.68, 1.0, distanceBehind));
          float alpha = (edge * ripple + center * 0.7) * noise * fade * 0.55;

          gl_FragColor = vec4(vec3(0.88, 0.95, 1.0), alpha);
        }
      `,
    });

    models.wake = new THREE.Mesh(geometry, material);
    models.wake.rotation.y = SHIP_ROTATION_Y;
    models.wake.position
      .copy(models.ship!.position)
      .addScaledVector(shipForward, -210);
    models.wake.position.y = SURFACE_EFFECT_LEVEL + 0.1;
    models.wake.renderOrder = 2;
    scene.value!.add(models.wake);

    renderMixins.set(models.wake, (delta) => {
      material.uniforms.time.value += delta;
      models
        .wake!.position.copy(models.ship!.position)
        .addScaledVector(shipForward, -210);
      models.wake!.position.y = SURFACE_EFFECT_LEVEL + 0.1;
    });
  };

  const loadShipModel = () => {
    return loadGltf(CONFIG.SHIP).then((gltf) => {
      models.shipModel = gltf.scene;
      splitCargoMesh(models.shipModel);
      const scale = 200;
      models.shipModel.scale.set(scale, scale, scale);
      models.ship = new THREE.Group();
      models.ship.position.set(0, 15, 40);
      models.ship.rotation.y = SHIP_ROTATION_Y;
      models.ship.add(models.shipModel);
      scene.value!.add(models.ship);

      const basePosition = models.ship.position.clone();
      const baseRotation = models.ship.rotation.clone();
      const targetCameraPosition = new THREE.Vector3();
      let elapsed = 0;
      renderMixins.set(models.ship, (delta) => {
        elapsed += delta;

        if (isSailing) {
          models.ship!.position.addScaledVector(
            shipForward,
            SHIP_SPEED * delta
          );

          const followFactor = 1 - Math.exp(-CAMERA_FOLLOW_SPEED * delta);
          targetCameraPosition.copy(models.ship!.position).add(cameraOffset);
          camera.value!.position.lerp(targetCameraPosition, followFactor);
          ocontrol.value!.target.lerp(models.ship!.position, followFactor);
          ocontrol.value!.update();
        }

        models.ship!.position.y =
          basePosition.y +
          Math.sin(elapsed * 0.55) * 0.42 +
          Math.sin(elapsed * 1.37 + 1.4) * 0.16 +
          Math.sin(elapsed * 2.41 + 0.3) * 0.06;
        models.ship!.rotation.x =
          baseRotation.x +
          Math.sin(elapsed * 0.43 + 0.7) * 0.006 +
          Math.sin(elapsed * 1.19) * 0.0025 +
          Math.sin(elapsed * 2.13 + 1.1) * 0.001;
        models.ship!.rotation.z =
          baseRotation.z +
          Math.sin(elapsed * 0.68 + 1.2) * 0.009 +
          Math.sin(elapsed * 1.71 + 0.2) * 0.0035 +
          Math.sin(elapsed * 2.83) * 0.0012;
      });

      loading.loaded += 1;
    });
  };

  const splitCargoMesh = (root: THREE.Group) => {
    root.traverse((object) => {
      if (!(object instanceof THREE.Mesh) || object.name !== "货物") return;

      const sourceGeometry = object.geometry.toNonIndexed();
      const position = sourceGeometry.getAttribute("position");
      const triangleCount = position.count / 3;
      const parent = object.parent;
      if (!parent) return;

      const parentTriangle = Array.from(
        { length: triangleCount },
        (_, index) => index
      );
      const findParent = (index: number): number => {
        while (parentTriangle[index] !== index) {
          parentTriangle[index] = parentTriangle[parentTriangle[index]];
          index = parentTriangle[index];
        }
        return index;
      };
      const union = (left: number, right: number) => {
        const leftParent = findParent(left);
        const rightParent = findParent(right);
        if (leftParent !== rightParent)
          parentTriangle[rightParent] = leftParent;
      };
      const vertexTriangle = new Map<string, number>();
      for (let triangle = 0; triangle < triangleCount; triangle += 1) {
        const vertices = [triangle * 3, triangle * 3 + 1, triangle * 3 + 2];
        vertices.forEach((vertex) => {
          const key = `${position.getX(vertex).toFixed(4)}:${position
            .getY(vertex)
            .toFixed(4)}:${position.getZ(vertex).toFixed(4)}`;
          const existingTriangle = vertexTriangle.get(key);
          if (existingTriangle !== undefined) union(triangle, existingTriangle);
          else vertexTriangle.set(key, triangle);
        });
      }

      const triangleGroups = new Map<number, number[]>();
      for (let triangle = 0; triangle < triangleCount; triangle += 1) {
        const group = findParent(triangle);
        const triangles = triangleGroups.get(group) ?? [];
        triangles.push(triangle);
        triangleGroups.set(group, triangles);
      }

      const material = object.material;
      Array.from(triangleGroups.values()).forEach((triangles, groupIndex) => {
        const geometry = new THREE.BufferGeometry();
        const vertices = triangles.flatMap((triangle) => [
          triangle * 3,
          triangle * 3 + 1,
          triangle * 3 + 2,
        ]);
        Object.keys(sourceGeometry.attributes).forEach((name) => {
          const attribute = sourceGeometry.getAttribute(name);
          const values = new Float32Array(vertices.length * attribute.itemSize);
          vertices.forEach((vertex, index) => {
            for (
              let component = 0;
              component < attribute.itemSize;
              component += 1
            ) {
              values[index * attribute.itemSize + component] =
                attribute.array[vertex * attribute.itemSize + component];
            }
          });
          geometry.setAttribute(
            name,
            new THREE.BufferAttribute(
              values,
              attribute.itemSize,
              attribute.normalized
            )
          );
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = `货物-${groupIndex + 1}`;
        mesh.position.copy(object.position);
        mesh.rotation.copy(object.rotation);
        mesh.scale.copy(object.scale);
        parent.add(mesh);
      });

      parent.remove(object);
      sourceGeometry.dispose();
    });
  };

  const loadLabels = () => {
    const ship = models.ship!;
    const labels = [
      { name: "船艏吃水11.5米", position: new THREE.Vector3(139, -38, 179) },
      {
        name: "左舷船舯吃水11.5米",
        position: new THREE.Vector3(28, -32, 26),
      },
      {
        name: "右舷船舯吃水11.5米",
        position: new THREE.Vector3(-18, -38, 58),
      },
      { name: "船艉吃水11.5米", position: new THREE.Vector3(-95, -39, -67) },
    ];

    ship.updateMatrixWorld(true);
    // labels.forEach(({ name, position }) => {
    //   const label = loadCSS2DByVue(WidgetLabel, { name });
    //   label.position.copy(ship.worldToLocal(position));
    //   ship.add(label);
    // });
  };
  nextTick(() => {
    boostrap();
  });

  return { container };
}

export default useShip;
