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
const CAMERA_TRAIL_OFFSET = 65;
const HEAVE_WAVE_SCALE = 6;
const PITCH_WAVE_SCALE = 18;
const ROLL_WAVE_SCALE = 12;
const SHIP_MOTION_RESPONSE = 1.2;
const WATER_LEVEL = -40;
const SURFACE_EFFECT_LEVEL = WATER_LEVEL + 0.8;
const WEATHER = {
  rainIntensity: 0.8,
  windDirection: new THREE.Vector3(0.45, 0, 0.2).normalize(),
  windSpeed: 8,
  fogDensity: 0.00055,
} as const;
const seaWind = new THREE.Vector2(
  WEATHER.windDirection.x,
  WEATHER.windDirection.z
).normalize();
const SEA_WAVES = [
  {
    direction: seaWind,
    amplitude: 0.46,
    wavelength: 280,
    angularSpeed: 0.78,
    phase: 0,
  },
  {
    direction: seaWind.clone().rotateAround(new THREE.Vector2(), 0.38),
    amplitude: 0.27,
    wavelength: 165,
    angularSpeed: 1.05,
    phase: 2.1,
  },
  {
    direction: seaWind.clone().rotateAround(new THREE.Vector2(), -0.62),
    amplitude: 0.12,
    wavelength: 95,
    angularSpeed: 1.5,
    phase: 4.4,
  },
] as const;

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
    rain: null as THREE.Points | null,
    containerInfo: null as CSS2DObject | null,
  };

  const shipForward = new THREE.Vector3(-1, 0, 0)
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), SHIP_ROTATION_Y)
    .normalize();
  const shipStarboard = shipForward
    .clone()
    .applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
  const waterFlow = {
    direction: [shipForward.x, shipForward.z] as const,
    speed: 0,
  };
  const cameraOffset = new THREE.Vector3();
  const bowPosition = new THREE.Vector3();
  const sternPosition = new THREE.Vector3();
  const portPosition = new THREE.Vector3();
  const starboardPosition = new THREE.Vector3();
  const rollRotation = new THREE.Quaternion();
  const pitchRotation = new THREE.Quaternion();
  const rollAxis = new THREE.Vector3(1, 0, 0);
  const pitchAxis = new THREE.Vector3(0, 0, 1);
  let isSailing = false;

  const sampleSeaHeight = (x: number, z: number, time: number) =>
    SEA_WAVES.reduce(
      (height, wave) =>
        height +
        wave.amplitude *
          Math.sin(
            ((x * wave.direction.x + z * wave.direction.y) *
              Math.PI *
              2) /
              wave.wavelength -
              time * wave.angularSpeed +
              wave.phase
          ),
      0
    );

  const boostrap = async () => {
    await loadExrEnv();
    await loadWaterEnv();
    await loadShipModel();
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
    const initialTarget = ocontrol.value!.target.clone();
    const entryTarget = models.ship!.position
      .clone()
      .addScaledVector(shipForward, -CAMERA_TRAIL_OFFSET);
    transitionAnimation({
      from: {
        x: camera.value!.position.x,
        y: camera.value!.position.y,
        z: camera.value!.position.z,
        progress: 0,
      },
      to: {
        x: -504 - shipForward.x * CAMERA_TRAIL_OFFSET,
        y: 180,
        z: 144 - shipForward.z * CAMERA_TRAIL_OFFSET,
        progress: 1,
      },
      duration: 2_000,
      easing: TWEEN.Easing.Quintic.InOut,
      onUpdate: ({ x, y, z, progress }) => {
        camera.value!.position.set(x, y, z);
        ocontrol.value!.target.lerpVectors(initialTarget, entryTarget, progress);
        ocontrol.value?.update();
      },
      onComplete() {
        ocontrol.value!.target
          .copy(models.ship!.position)
          .addScaledVector(shipForward, -CAMERA_TRAIL_OFFSET);
        cameraOffset.copy(camera.value!.position).sub(ocontrol.value!.target);
        ocontrol.value!.update();
        isSailing = true;
        waterFlow.speed = (SHIP_SPEED * 0.25) / 103;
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
      flow: waterFlow,
    }).then((water) => {
      models.water = water;
      const renderReflection = water.onBeforeRender;
      water.onBeforeRender = (...args) => {
        // Surface foam should not appear a second time in the water reflection.
        const surfaceEffects = [models.waterlineFoam, models.wake].filter(
          (effect): effect is THREE.Mesh => effect !== null
        );
        const visibility = surfaceEffects.map((effect) => effect.visible);
        surfaceEffects.forEach((effect) => (effect.visible = false));
        try {
          renderReflection.apply(water, args);
        } finally {
          surfaceEffects.forEach(
            (effect, index) => (effect.visible = visibility[index])
          );
        }
      };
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

  const loadWaterlineFoam = () => {
    const geometry = new THREE.PlaneGeometry(460, 150, 1, 1);
    geometry.rotateX(-Math.PI * 0.5);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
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

        float noise(vec2 point) {
          vec2 cell = floor(point);
          vec2 f = fract(point);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(random(cell), random(cell + vec2(1.0, 0.0)), f.x),
            mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0)), f.x),
            f.y
          );
        }

        void main() {
          vec2 p = (vUv - 0.5) * vec2(460.0, 150.0);
          float halfWidth = mix(5.0, 32.0, smoothstep(-200.0, -145.0, p.x));
          float fromHull = abs(p.y) - halfWidth;
          float side = exp(-pow(abs(fromHull - 4.0) / 10.0, 2.0))
            * smoothstep(-205.0, -175.0, p.x)
            * (1.0 - smoothstep(175.0, 205.0, p.x));
          float bowRadius = length(vec2(p.x + 185.0, p.y * 1.1));
          float bow = exp(-pow(abs(bowRadius - 30.0) / 9.0, 2.0))
            * (1.0 - smoothstep(-190.0, -170.0, p.x));

          vec2 flow = vec2((p.x - time * 12.0) / 14.0, p.y / 8.0);
          float breakup = noise(flow) * 0.62 + noise(flow * 2.2 + 11.0) * 0.38;
          float froth = smoothstep(0.2, 0.72, breakup);
          float ripples = 0.7 + 0.3 * sin(p.x * 0.24 - time * 2.0 + abs(p.y) * 0.3);
          float alpha = clamp((side * ripples + bow * 1.15) * (0.25 + 0.75 * froth) * 0.55, 0.0, 0.7);
          gl_FragColor = vec4(vec3(0.85, 0.94, 0.97), alpha);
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
  };

  const loadWake = () => {
    const wakeLength = 650;
    const sternOffset = 190;
    const geometry = new THREE.PlaneGeometry(wakeLength, 360, 1, 1);
    geometry.rotateX(-Math.PI * 0.5);
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      uniforms: {
        time: { value: 0 },
        speed: { value: SHIP_SPEED },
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
        uniform float speed;
        varying vec2 vUv;

        float random(vec2 point) {
          return fract(sin(dot(point, vec2(12.9898, 78.233))) * 43758.5453);
        }

        float noise(vec2 point) {
          vec2 cell = floor(point);
          vec2 f = fract(point);
          f = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(random(cell), random(cell + vec2(1.0, 0.0)), f.x),
            mix(random(cell + vec2(0.0, 1.0)), random(cell + vec2(1.0)), f.x),
            f.y
          );
        }

        void main() {
          float distanceBehind = vUv.x;
          float across = abs(vUv.y - 0.5) * 2.0;
          float width = mix(0.12, 0.85, distanceBehind);
          float envelope = 1.0 - smoothstep(width * 0.65, width, across);
          float fade = smoothstep(0.0, 0.025, distanceBehind)
            * (1.0 - smoothstep(0.18, 1.0, distanceBehind));

          vec2 flow = vec2((distanceBehind * 650.0 - time * speed) / 15.0,
                           (vUv.y - 0.5) * 22.0);
          float turbulence = noise(flow) * 0.58
            + noise(flow * 2.1 + 8.0) * 0.29
            + noise(flow * 4.3 + 17.0) * 0.13;
          float foam = smoothstep(0.38, 0.75, turbulence);
          float center = 1.0 - smoothstep(0.03, mix(0.24, 0.48, distanceBehind), across);
          float arms = exp(-pow((across - width * 0.7) / 0.12, 2.0));
          float ripple = 0.5 + 0.5 * sin(distanceBehind * 55.0
            - across * 20.0 - time * speed * 55.0 / 650.0);
          float alpha = envelope * fade *
            (center * (0.06 + foam * 0.22) + foam * 0.06
              + arms * ripple * foam * 0.12);
          gl_FragColor = vec4(vec3(0.78, 0.88, 0.91), alpha);
        }
      `,
    });

    models.wake = new THREE.Mesh(geometry, material);
    models.wake.rotation.y = SHIP_ROTATION_Y;
    models.wake.position
      .copy(models.ship!.position)
      .addScaledVector(shipForward, -(sternOffset + wakeLength / 2));
    models.wake.position.y = SURFACE_EFFECT_LEVEL;
    models.wake.renderOrder = 2;
    scene.value!.add(models.wake);

    renderMixins.set(models.wake, (delta) => {
      material.uniforms.time.value += delta;
      models
        .wake!.position.copy(models.ship!.position)
        .addScaledVector(shipForward, -(sternOffset + wakeLength / 2));
      models.wake!.position.y = SURFACE_EFFECT_LEVEL;
    });
  };

  const loadShipModel = () => {
    return loadGltf(CONFIG.SHIP).then((gltf) => {
      models.shipModel = gltf.scene;
      splitCargoMesh(models.shipModel);
      const scale = 200;
      models.shipModel.scale.set(scale, scale, scale);
      models.ship = new THREE.Group();
      models.ship.position.set(0, 9, 40);
      models.ship.rotation.y = SHIP_ROTATION_Y;
      models.ship.add(models.shipModel);
      scene.value!.add(models.ship);

      const coursePosition = models.ship.position.clone();
      const baseRotation = models.ship.quaternion.clone();
      const targetCameraPosition = new THREE.Vector3();
      const cameraTarget = new THREE.Vector3();
      let elapsed = 0;
      let heave = 0;
      let pitch = 0;
      let roll = 0;
      renderMixins.set(models.ship, (delta) => {
        elapsed += delta;

        if (isSailing) {
          coursePosition.addScaledVector(shipForward, SHIP_SPEED * delta);

          const followFactor = 1 - Math.exp(-CAMERA_FOLLOW_SPEED * delta);
          cameraTarget
            .copy(coursePosition)
            .addScaledVector(shipForward, -CAMERA_TRAIL_OFFSET);
          targetCameraPosition.copy(cameraTarget).add(cameraOffset);
          camera.value!.position.lerp(targetCameraPosition, followFactor);
          ocontrol.value!.target.lerp(cameraTarget, followFactor);
          ocontrol.value!.update();
        }

        const shipPosition = models.ship!.position;
        const surge =
          Math.sin(elapsed * 0.42) * 6 +
          Math.sin(elapsed * 0.71 + 0.6) * 1.5;
        shipPosition.copy(coursePosition).addScaledVector(shipForward, surge);
        bowPosition.copy(shipPosition).addScaledVector(shipForward, 150);
        sternPosition.copy(shipPosition).addScaledVector(shipForward, -140);
        portPosition.copy(shipPosition).addScaledVector(shipStarboard, -32);
        starboardPosition.copy(shipPosition).addScaledVector(shipStarboard, 32);

        const bowHeight = sampleSeaHeight(
          bowPosition.x,
          bowPosition.z,
          elapsed
        );
        const sternHeight = sampleSeaHeight(
          sternPosition.x,
          sternPosition.z,
          elapsed
        );
        const portHeight = sampleSeaHeight(
          portPosition.x,
          portPosition.z,
          elapsed
        );
        const starboardHeight = sampleSeaHeight(
          starboardPosition.x,
          starboardPosition.z,
          elapsed
        );

        const response = 1 - Math.exp(-SHIP_MOTION_RESPONSE * delta);
        heave = THREE.MathUtils.lerp(
          heave,
          ((bowHeight + sternHeight + portHeight + starboardHeight) / 4) *
            HEAVE_WAVE_SCALE,
          response
        );
        pitch = THREE.MathUtils.lerp(
          pitch,
          Math.atan2((bowHeight - sternHeight) * PITCH_WAVE_SCALE, 290),
          response
        );
        roll = THREE.MathUtils.lerp(
          roll,
          Math.atan2((starboardHeight - portHeight) * ROLL_WAVE_SCALE, 64),
          response
        );
        shipPosition.y = coursePosition.y + heave;
        models.ship!.quaternion
          .copy(baseRotation)
          .multiply(rollRotation.setFromAxisAngle(rollAxis, -roll))
          .multiply(pitchRotation.setFromAxisAngle(pitchAxis, -pitch));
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
