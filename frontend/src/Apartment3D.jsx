import React, { useRef, useEffect, useCallback, useState } from 'react';
import * as THREE from 'three';

// ============================================================================
// 1. DIGITAL TWIN ROOM CONFIGURATION & LOGICALLY CORRECT COORDINATES
// ============================================================================
// Footprint: 16x16 units (4 rooms, each 8x8 units)
// - Top-Left: Bedroom     (X: -8..0, Z: -8..0)
// - Top-Right: Balcony    (X:  0..8, Z: -8..0)
// - Bottom-Left: Living   (X: -8..0, Z:  0..8)
// - Bottom-Right: Kitchen (X:  0..8, Z:  0..8)
export const ROOM_CONFIG = {
  bedroom: {
    id: 'bedroom',
    name: 'PHÒNG NGỦ',
    center: new THREE.Vector3(-3.2, 1.62, -3.8),
    defaultYaw: -2.35,
    lightPos: new THREE.Vector3(-4, 3.85, -4),
    badgePos: new THREE.Vector3(-4, 2.9, -4),
    switchPos: new THREE.Vector3(-0.13, 1.45, -1.75),
    switchRotY: -Math.PI / 2,
    lightKey: 'light_bed',
    toggleMethod: 'setBed'
  },
  balcony: {
    id: 'balcony',
    name: 'BAN CÔNG',
    center: new THREE.Vector3(4.5, 1.62, -3.8),
    defaultYaw: -1.5,
    lightPos: new THREE.Vector3(4.0, 3.1, -4),
    badgePos: new THREE.Vector3(4, 2.7, -4),
    switchPos: new THREE.Vector3(0.13, 1.45, -2.10),
    switchRotY: Math.PI / 2,
    lightKey: 'light_balcony',
    toggleMethod: 'setBalcony'
  },
  living: {
    id: 'living',
    name: 'PHÒNG KHÁCH',
    center: new THREE.Vector3(-2.6, 1.62, 4.0),
    defaultYaw: -1.57, // Facing West toward TV wall
    lightPos: new THREE.Vector3(-4, 3.85, 4),
    badgePos: new THREE.Vector3(-4, 2.9, 4),
    switchPos: new THREE.Vector3(-0.13, 1.45, 1.15),
    switchRotY: -Math.PI / 2,
    lightKey: 'light_living',
    toggleMethod: 'setLiving'
  },
  kitchen: {
    id: 'kitchen',
    name: 'PHÒNG BẾP',
    center: new THREE.Vector3(2.6, 1.62, 3.8),
    defaultYaw: 0.85, // Looking toward kitchen counter & dining
    lightPos: new THREE.Vector3(4, 3.85, 4),
    badgePos: new THREE.Vector3(4, 2.9, 4),
    switchPos: new THREE.Vector3(0.13, 1.45, 2.05),
    switchRotY: Math.PI / 2,
    lightKey: 'light_kitchen',
    toggleMethod: 'setKitchen'
  }
};

export default function Apartment3D({
  twinData,
  onToggle,
  onToggleMismatch,
  viewMode = 'overview',
  setViewMode,
  autoRotate = false,
  onRoomChange
}) {
  const containerRef = useRef(null);
  const hotspotsLayerRef = useRef(null);
  const [walkToast, setWalkToast] = useState('');
  const [joyOffset, setJoyOffset] = useState({ x: 0, y: 0 });
  const [isMobileViewport, setIsMobileViewport] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 768
  );
  const joyActiveRef = useRef(false);
  const joyOriginRef = useRef({ x: 0, y: 0 });

  const threeRefs = useRef({
    scene: null,
    camera: null,
    renderer: null,
    animFrameId: null,
    roomPointLights: {},
    roomFillLights: {},
    roomBulbMeshes: {},
    roomAccentLights: { bedroom: [], living: [], kitchen: [], balcony: [] },
    ambientLight: null,
    hemiLight: null,
    dirLight: null,
    wallSwitchLeds: {},
    wallSwitchLevers: {},
    fanButtonLeds: {},
    fanButtonCaps: {},
    fanBladesMesh: null,
    buzzerBeaconMesh: null,
    buzzerPointLight: null,
    ceilingGroup: null,
    frontCutawayWallsGroup: null,
    poolWaterMesh: null,
    proceduralTextures: {},
    hotspotItems: [],
    interactables: [],
    thermoCanvas: null,
    thermoTex: null,
    lastReportedRoom: 'PHÒNG KHÁCH',
    // Camera parameters
    targetCameraFov: 46,
    orbitTarget: new THREE.Vector3(0, 1.1, 0),
    targetOrbitCenter: new THREE.Vector3(0, 1.1, 0),
    orbitSpherical: { radius: 24.5, phi: Math.PI / 3.05, theta: Math.PI / 4.2 },
    targetSpherical: { radius: 24.5, phi: Math.PI / 3.05, theta: Math.PI / 4.2 },
    fpPosition: new THREE.Vector3(-1.4, 1.62, 5.4),
    targetFpPosition: new THREE.Vector3(-1.4, 1.62, 5.4),
    fpYaw: -2.15,
    fpPitch: -0.02,
    targetFpYaw: -2.15,
    targetFpPitch: -0.02,
    isPointerDown: false,
    prevPointer: { x: 0, y: 0 },
    pointerDownPos: { x: 0, y: 0 },
    pointerDragDist: 0,
    keysPressed: {},
    virtualMove: { x: 0, y: 0 },
    currentMode: 'overview'
  });

  const callbacksRef = useRef({
    onToggle,
    onToggleMismatch,
    setViewMode,
    twinData,
    viewMode,
    autoRotate,
    onRoomChange
  });

  useEffect(() => {
    callbacksRef.current = {
      onToggle,
      onToggleMismatch,
      setViewMode,
      twinData,
      viewMode,
      autoRotate,
      onRoomChange
    };
  }, [onToggle, onToggleMismatch, setViewMode, twinData, viewMode, autoRotate, onRoomChange]);

  // Procedural Canvas Textures
  const createProceduralTextures = useCallback((renderer) => {
    const maxAnisotropy = renderer ? renderer.capabilities.getMaxAnisotropy() : 4;
    const tuneTex = (tex, rx = 1, ry = 1) => {
      tex.wrapS = THREE.RepeatWrapping;
      tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(rx, ry);
      tex.anisotropy = maxAnisotropy;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.needsUpdate = true;
      return tex;
    };

    // 0. Fabric & Wall Plaster Bump Map
    const fabricCanvas = document.createElement('canvas');
    fabricCanvas.width = 256;
    fabricCanvas.height = 256;
    const fCtx = fabricCanvas.getContext('2d');
    fCtx.fillStyle = '#808080';
    fCtx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 2) {
      for (let x = 0; x < 256; x += 2) {
        const v = 115 + Math.floor(Math.random() * 25) + ((x + y) % 4 === 0 ? 12 : -8);
        fCtx.fillStyle = `rgb(${v},${v},${v})`;
        fCtx.fillRect(x, y, 2, 2);
      }
    }
    const fabricBumpTex = tuneTex(new THREE.CanvasTexture(fabricCanvas), 10, 10);

    // 1. Warm Walnut Hardwood Planks
    const woodCanvas = document.createElement('canvas');
    woodCanvas.width = 512;
    woodCanvas.height = 512;
    const wCtx = woodCanvas.getContext('2d');
    wCtx.fillStyle = '#7c4728';
    wCtx.fillRect(0, 0, 512, 512);
    const planks = 8;
    const pH = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const y = i * pH;
      const shades = ['#8a5230', '#784425', '#824b2a', '#6e3d20'];
      wCtx.fillStyle = shades[i % shades.length];
      wCtx.fillRect(0, y, 512, pH - 2);
      wCtx.strokeStyle = 'rgba(45, 20, 8, 0.22)';
      wCtx.lineWidth = 1.8;
      for (let g = 0; g < 16; g++) {
        wCtx.beginPath();
        const gy = y + Math.random() * (pH - 4);
        wCtx.moveTo(0, gy);
        wCtx.bezierCurveTo(170, gy + (Math.random() * 5 - 2.5), 340, gy + (Math.random() * 5 - 2.5), 512, gy);
        wCtx.stroke();
      }
      const jointX = ((i * 173) % 400) + 50;
      wCtx.fillStyle = '#3b1d0e';
      wCtx.fillRect(jointX, y, 2, pH);
      wCtx.fillRect(0, y + pH - 2, 512, 2);
    }
    const woodTex = tuneTex(new THREE.CanvasTexture(woodCanvas), 3.5, 3.5);

    // 2. Calacatta Marble Tiles (Kitchen)
    const tileCanvas = document.createElement('canvas');
    tileCanvas.width = 512;
    tileCanvas.height = 512;
    const tCtx = tileCanvas.getContext('2d');
    tCtx.fillStyle = '#cbd5e1';
    tCtx.fillRect(0, 0, 512, 512);
    const tCount = 4;
    const tSize = 512 / tCount;
    for (let r = 0; r < tCount; r++) {
      for (let c = 0; c < tCount; c++) {
        const tx = c * tSize;
        const ty = r * tSize;
        const grad = tCtx.createLinearGradient(tx, ty, tx + tSize, ty + tSize);
        grad.addColorStop(0, '#f8fafc');
        grad.addColorStop(0.5, '#f1f5f9');
        grad.addColorStop(1, '#e2e8f0');
        tCtx.fillStyle = grad;
        tCtx.fillRect(tx + 2, ty + 2, tSize - 4, tSize - 4);
        tCtx.strokeStyle = 'rgba(148, 163, 184, 0.32)';
        tCtx.lineWidth = 1.5;
        tCtx.beginPath();
        tCtx.moveTo(tx + 8, ty + tSize * 0.25);
        tCtx.quadraticCurveTo(tx + tSize * 0.5, ty + tSize * 0.55, tx + tSize - 8, ty + tSize * 0.85);
        tCtx.stroke();
      }
    }
    const tileTex = tuneTex(new THREE.CanvasTexture(tileCanvas), 2.5, 2.5);

    // 3. Outdoor Teak Decking Slats (Balcony & Pool)
    const deckCanvas = document.createElement('canvas');
    deckCanvas.width = 512;
    deckCanvas.height = 512;
    const dCtx = deckCanvas.getContext('2d');
    dCtx.fillStyle = '#241409';
    dCtx.fillRect(0, 0, 512, 512);
    const slats = 14;
    const sH = 512 / slats;
    for (let i = 0; i < slats; i++) {
      dCtx.fillStyle = i % 2 === 0 ? '#704020' : '#613619';
      dCtx.fillRect(0, i * sH, 512, sH - 3);
    }
    const deckTex = tuneTex(new THREE.CanvasTexture(deckCanvas), 3, 3);

    // 4. Smart TV UI Texture
    const tvCanvas = document.createElement('canvas');
    tvCanvas.width = 512;
    tvCanvas.height = 256;
    const tvCtx = tvCanvas.getContext('2d');
    const tvGrad = tvCtx.createLinearGradient(0, 0, 512, 256);
    tvGrad.addColorStop(0, '#0369a1');
    tvGrad.addColorStop(0.5, '#1e1b4b');
    tvGrad.addColorStop(1, '#c2410c');
    tvCtx.fillStyle = tvGrad;
    tvCtx.fillRect(0, 0, 512, 256);
    tvCtx.fillStyle = 'rgba(255,255,255,0.95)';
    tvCtx.font = 'bold 28px Inter, sans-serif';
    tvCtx.fillText('SMART HOME OS • 27.8°C', 40, 65);
    tvCtx.font = '18px Inter, sans-serif';
    tvCtx.fillStyle = 'rgba(125, 211, 252, 0.95)';
    tvCtx.fillText('Digital Twin Real-Time Synchronization', 40, 102);
    const tvTex = tuneTex(new THREE.CanvasTexture(tvCanvas), 1, 1);

    // 5. Courtyard Stone Pavers
    const stoneCanvas = document.createElement('canvas');
    stoneCanvas.width = 512;
    stoneCanvas.height = 512;
    const stCtx = stoneCanvas.getContext('2d');
    stCtx.fillStyle = '#1e293b';
    stCtx.fillRect(0, 0, 512, 512);
    const pGrid = 4;
    const pSz = 512 / pGrid;
    for (let r = 0; r < pGrid; r++) {
      for (let c = 0; c < pGrid; c++) {
        stCtx.fillStyle = (r + c) % 2 === 0 ? '#334155' : '#2c3a4f';
        stCtx.fillRect(c * pSz + 3, r * pSz + 3, pSz - 6, pSz - 6);
      }
    }
    const stoneTex = tuneTex(new THREE.CanvasTexture(stoneCanvas), 8, 8);

    // 6. Lush Grass
    const grassCanvas = document.createElement('canvas');
    grassCanvas.width = 512;
    grassCanvas.height = 512;
    const gCtx = grassCanvas.getContext('2d');
    gCtx.fillStyle = '#142e1b';
    gCtx.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 4000; i++) {
      const gx = Math.random() * 512;
      const gy = Math.random() * 512;
      gCtx.fillStyle = Math.random() > 0.5 ? '#1a3a23' : '#102616';
      gCtx.fillRect(gx, gy, 3, 3);
    }
    const grassTex = tuneTex(new THREE.CanvasTexture(grassCanvas), 14, 14);

    // 7. City Skyline Windows
    const bldgCanvas = document.createElement('canvas');
    bldgCanvas.width = 256;
    bldgCanvas.height = 512;
    const bCtx = bldgCanvas.getContext('2d');
    bCtx.fillStyle = '#0b1120';
    bCtx.fillRect(0, 0, 256, 512);
    for (let r = 0; r < 16; r++) {
      for (let c = 0; c < 6; c++) {
        const lit = (r * 7 + c * 3) % 5 === 0;
        bCtx.fillStyle = lit ? 'rgba(253, 230, 138, 0.75)' : '#111827';
        bCtx.fillRect(14 + c * 38, 16 + r * 30, 24, 16);
      }
    }
    const bldgTex = tuneTex(new THREE.CanvasTexture(bldgCanvas), 1, 1);

    return { fabricBumpTex, woodTex, tileTex, deckTex, tvTex, stoneTex, grassTex, bldgTex };
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const r = threeRefs.current;

    // Create Scene, Camera, Renderer
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b132b);
    scene.fog = new THREE.FogExp2(0x0b132b, 0.006);
    r.scene = scene;

    const camera = new THREE.PerspectiveCamera(46, container.clientWidth / container.clientHeight, 0.28, 190);
    r.camera = camera;

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.innerHTML = '';
    container.appendChild(renderer.domElement);
    r.renderer = renderer;

    const textures = createProceduralTextures(renderer);
    r.proceduralTextures = textures;

    // Environmental Lights (Ban đêm mờ tối để khi tắt đèn phòng thực sự tối sâu)
    const ambient = new THREE.AmbientLight(0x0f172a, 0.06);
    scene.add(ambient);
    r.ambientLight = ambient;

    const hemiLight = new THREE.HemisphereLight(0xbae6fd, 0x3b2314, 0.08);
    hemiLight.position.set(0, 35, 0);
    scene.add(hemiLight);
    r.hemiLight = hemiLight;

    const dirLight = new THREE.DirectionalLight(0x94a3b8, 0.14);
    dirLight.position.set(22, 34, 24);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.width = 2048;
    dirLight.shadow.mapSize.height = 2048;
    dirLight.shadow.camera.near = 2.0;
    dirLight.shadow.camera.far = 85;
    const d = 22;
    dirLight.shadow.camera.left = -d;
    dirLight.shadow.camera.right = d;
    dirLight.shadow.camera.top = d;
    dirLight.shadow.camera.bottom = -d;
    dirLight.shadow.bias = -0.0012;
    dirLight.shadow.normalBias = 0.03;
    scene.add(dirLight);
    r.dirLight = dirLight;

    // ============================================================================
    // SURROUNDING ENVIRONMENT (Villa Estate, Courtyard, Pool, Trees, Street)
    // ============================================================================
    // 1. Twilight Sky Dome
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 16;
    skyCanvas.height = 256;
    const sCtx = skyCanvas.getContext('2d');
    const skyGrad = sCtx.createLinearGradient(0, 0, 0, 256);
    skyGrad.addColorStop(0, '#040814');
    skyGrad.addColorStop(0.45, '#0f172a');
    skyGrad.addColorStop(0.78, '#1e293b');
    skyGrad.addColorStop(0.92, '#334155');
    skyGrad.addColorStop(1, '#475569');
    sCtx.fillStyle = skyGrad;
    sCtx.fillRect(0, 0, 16, 256);
    const skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(145, 32, 24),
      new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(skyCanvas), side: THREE.BackSide, fog: false })
    );
    scene.add(skyDome);

    // 2. Outer Grass Ground Plane
    const lawnMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(170, 170),
      new THREE.MeshStandardMaterial({ map: textures.grassTex, roughness: 0.95 })
    );
    lawnMesh.rotation.x = -Math.PI / 2;
    lawnMesh.position.y = -0.58;
    lawnMesh.receiveShadow = true;
    scene.add(lawnMesh);

    // 3. Villa Courtyard Stone Slab
    const courtyardSlab = new THREE.Mesh(
      new THREE.BoxGeometry(36, 0.22, 32),
      new THREE.MeshStandardMaterial({ map: textures.stoneTex, roughness: 0.78 })
    );
    courtyardSlab.position.set(2.0, -0.45, 1.0);
    courtyardSlab.receiveShadow = true;
    scene.add(courtyardSlab);

    // Garden Beds
    const addGardenBed = (gx, gz, gw, gd) => {
      const curb = new THREE.Mesh(
        new THREE.BoxGeometry(gw + 0.3, 0.22, gd + 0.3),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.7 })
      );
      curb.position.set(gx, -0.26, gz);
      curb.receiveShadow = true;
      scene.add(curb);

      const turf = new THREE.Mesh(
        new THREE.BoxGeometry(gw, 0.26, gd),
        new THREE.MeshStandardMaterial({ map: textures.grassTex, roughness: 0.9 })
      );
      turf.position.set(gx, -0.22, gz);
      turf.receiveShadow = true;
      scene.add(turf);
    };
    addGardenBed(-12.2, -2.5, 4.2, 21.0);
    addGardenBed(1.5, -11.8, 22.0, 3.6);
    addGardenBed(11.5, 11.2, 11.0, 4.2);

    // 4. Veranda Podium & Entry Steps
    const verandaPodium = new THREE.Mesh(
      new THREE.BoxGeometry(20.6, 0.22, 20.6),
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.65 })
    );
    verandaPodium.position.set(-0.2, -0.22, 0.4);
    verandaPodium.receiveShadow = true;
    scene.add(verandaPodium);

    for (let s = 0; s < 3; s++) {
      const stepW = 6.2 + s * 0.5;
      const stepD = 1.2 + s * 0.45;
      const stepY = -0.10 - s * 0.09;
      const stepMesh = new THREE.Mesh(
        new THREE.BoxGeometry(stepW, 0.08, stepD),
        new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.6 })
      );
      stepMesh.position.set(-2.5, stepY, 8.8 + s * 0.55);
      stepMesh.receiveShadow = true;
      scene.add(stepMesh);

      const stepGlow = new THREE.Mesh(
        new THREE.BoxGeometry(stepW - 0.2, 0.025, 0.04),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 1.8 })
      );
      stepGlow.position.set(-2.5, stepY + 0.02, 8.8 + s * 0.55 + stepD / 2 + 0.02);
      scene.add(stepGlow);
    }

    // 5. Pool Deck & Infinity Pool
    const poolDeck = new THREE.Mesh(
      new THREE.BoxGeometry(8.2, 0.26, 17.6),
      new THREE.MeshStandardMaterial({ map: textures.deckTex, roughness: 0.65 })
    );
    poolDeck.position.set(12.6, -0.21, -0.2);
    poolDeck.receiveShadow = true;
    scene.add(poolDeck);

    const poolCoping = new THREE.Mesh(
      new THREE.BoxGeometry(5.6, 0.08, 13.6),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.4 })
    );
    poolCoping.position.set(13.0, -0.04, -0.2);
    scene.add(poolCoping);

    const poolBasin = new THREE.Mesh(
      new THREE.BoxGeometry(5.0, 0.06, 13.0),
      new THREE.MeshStandardMaterial({ color: 0x0369a1, emissive: 0x0284c7, emissiveIntensity: 0.5 })
    );
    poolBasin.position.set(13.0, -0.05, -0.2);
    scene.add(poolBasin);

    const poolWaterMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(4.9, 12.9),
      new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.4,
        transparent: true,
        opacity: 0.86,
        roughness: 0.08,
        metalness: 0.1
      })
    );
    poolWaterMesh.rotation.x = -Math.PI / 2;
    poolWaterMesh.position.set(13.0, 0.015, -0.2);
    scene.add(poolWaterMesh);
    r.poolWaterMesh = poolWaterMesh;

    [-4.2, 3.8].forEach((lz) => {
      const lounger = new THREE.Mesh(
        new THREE.BoxGeometry(1.9, 0.18, 0.85),
        new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.8 })
      );
      lounger.position.set(9.4, 0.02, lz);
      lounger.castShadow = true;
      scene.add(lounger);
    });

    // 6. Perimeter Fence & Gate Pillars
    const fenceWallMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.75 });
    const fenceSlatMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, metalness: 0.5, roughness: 0.4 });
    const addFenceSegment = (fx, fz, fw, fd) => {
      const base = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.55, fd), fenceWallMat);
      base.position.set(fx, -0.06, fz);
      base.castShadow = true;
      scene.add(base);
      const topRail = new THREE.Mesh(new THREE.BoxGeometry(fw, 0.9, fd * 0.5), fenceSlatMat);
      topRail.position.set(fx, 0.68, fz);
      scene.add(topRail);
    };
    addFenceSegment(2.0, -14.8, 35.6, 0.35);
    addFenceSegment(-15.8, 1.0, 0.35, 31.6);
    addFenceSegment(19.8, 1.0, 0.35, 31.6);
    addFenceSegment(-10.5, 16.8, 10.6, 0.35);
    addFenceSegment(10.5, 16.8, 18.6, 0.35);

    [-5.2, 1.2].forEach((px) => {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.65, 1.65, 0.65), fenceWallMat);
      pillar.position.set(px, 0.48, 16.8);
      pillar.castShadow = true;
      scene.add(pillar);
      const pCap = new THREE.Mesh(
        new THREE.BoxGeometry(0.5, 0.12, 0.5),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2.2 })
      );
      pCap.position.set(px, 1.38, 16.8);
      scene.add(pCap);
    });

    // 7. Street & Dashed Line
    const roadMesh = new THREE.Mesh(
      new THREE.BoxGeometry(120, 0.14, 5.2),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.88 })
    );
    roadMesh.position.set(0, -0.50, 20.0);
    roadMesh.receiveShadow = true;
    scene.add(roadMesh);

    for (let rx = -45; rx <= 45; rx += 6) {
      const stripe = new THREE.Mesh(
        new THREE.BoxGeometry(2.8, 0.02, 0.18),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, roughness: 0.6 })
      );
      stripe.position.set(rx, -0.42, 20.0);
      scene.add(stripe);
    }

    // 8. Trees
    const addGardenTree = (tx, tz, scale = 1.0) => {
      const tg = new THREE.Group();
      tg.position.set(tx, -0.1, tz);
      tg.scale.setScalar(scale);

      const trunk = new THREE.Mesh(
        new THREE.CylinderGeometry(0.18, 0.28, 2.2, 12),
        new THREE.MeshStandardMaterial({ color: 0x451a03, roughness: 0.9 })
      );
      trunk.position.y = 1.1;
      trunk.castShadow = true;
      tg.add(trunk);

      const canopyMat = new THREE.MeshStandardMaterial({
        color: 0x15803d,
        bumpMap: textures.fabricBumpTex,
        bumpScale: 0.04,
        roughness: 0.85
      });
      const c1 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.35, 1), canopyMat);
      c1.position.set(0, 2.7, 0);
      c1.castShadow = true;
      tg.add(c1);

      const c2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 1), canopyMat);
      c2.position.set(0.65, 2.3, 0.45);
      c2.castShadow = true;
      tg.add(c2);

      const c3 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 1), canopyMat);
      c3.position.set(-0.6, 2.4, -0.4);
      c3.castShadow = true;
      tg.add(c3);

      const ring = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.5, 0.06, 16),
        new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 2.0 })
      );
      ring.position.y = 0.04;
      tg.add(ring);

      scene.add(tg);
    };

    addGardenTree(-12.2, -9.2, 1.2);
    addGardenTree(-12.2, 2.5, 1.1);
    addGardenTree(-12.2, 10.2, 1.25);
    addGardenTree(11.5, 11.2, 1.15);
    addGardenTree(14.5, -11.5, 1.3);
    addGardenTree(2.0, -11.8, 1.1);

    // 9. Skyline
    const numBuildings = 40;
    for (let i = 0; i < numBuildings; i++) {
      const angle = (i / numBuildings) * Math.PI * 2;
      const dist = 68 + (i % 3) * 14;
      const bw = 5.0 + (i % 4) * 1.8;
      const bd = 5.0 + ((i + 2) % 4) * 1.6;
      const bh = 12 + ((i * 7) % 26);

      const bMat = new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        map: textures.bldgTex,
        emissive: 0xfde68a,
        emissiveMap: textures.bldgTex,
        emissiveIntensity: 0.42,
        roughness: 0.5
      });
      const bMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), bMat);
      bMesh.position.set(Math.cos(angle) * dist, bh / 2 - 0.55, Math.sin(angle) * dist);
      bMesh.lookAt(0, bh / 2, 0);
      scene.add(bMesh);
    }

    // ============================================================================
    // VILLA ARCHITECTURE & LOGICALLY CORRECT PASSAGEWAYS
    // ============================================================================
    const baseMesh = new THREE.Mesh(
      new THREE.BoxGeometry(17.2, 0.20, 17.2),
      new THREE.MeshStandardMaterial({
        color: 0x1e293b,
        bumpMap: textures.fabricBumpTex,
        bumpScale: 0.02,
        roughness: 0.75
      })
    );
    baseMesh.position.y = -0.11;
    baseMesh.receiveShadow = true;
    scene.add(baseMesh);

    const floorGeo = new THREE.BoxGeometry(7.94, 0.08, 7.94);

    const woodMat = new THREE.MeshStandardMaterial({
      map: textures.woodTex,
      bumpMap: textures.woodTex,
      bumpScale: 0.015,
      roughness: 0.48,
      metalness: 0.04
    });
    const bedFloor = new THREE.Mesh(floorGeo, woodMat);
    bedFloor.position.set(-4, 0.04, -4);
    bedFloor.receiveShadow = true;
    scene.add(bedFloor);

    const livingFloor = new THREE.Mesh(floorGeo, woodMat);
    livingFloor.position.set(-4, 0.04, 4);
    livingFloor.receiveShadow = true;
    scene.add(livingFloor);

    const tileMat = new THREE.MeshStandardMaterial({
      map: textures.tileTex,
      roughness: 0.25,
      metalness: 0.08
    });
    const kitchenFloor = new THREE.Mesh(floorGeo, tileMat);
    kitchenFloor.position.set(4, 0.04, 4);
    kitchenFloor.receiveShadow = true;
    scene.add(kitchenFloor);

    const deckMat = new THREE.MeshStandardMaterial({
      map: textures.deckTex,
      bumpMap: textures.deckTex,
      bumpScale: 0.02,
      roughness: 0.65
    });
    const balconyFloor = new THREE.Mesh(floorGeo, deckMat);
    balconyFloor.position.set(4, 0.04, -4);
    balconyFloor.receiveShadow = true;
    scene.add(balconyFloor);

    const wallMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      bumpMap: textures.fabricBumpTex,
      bumpScale: 0.008,
      roughness: 0.88,
      metalness: 0.0
    });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.5, metalness: 0.15 });
    const woodDoorMat = new THREE.MeshStandardMaterial({
      color: 0x6b3410,
      bumpMap: textures.woodTex,
      bumpScale: 0.01,
      roughness: 0.55
    });
    const windowGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      transparent: true,
      opacity: 0.24,
      roughness: 0.05,
      metalness: 0.1
    });
    const curtainMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      bumpMap: textures.fabricBumpTex,
      bumpScale: 0.03,
      roughness: 0.95,
      transparent: true,
      opacity: 0.85
    });

    const wallH = 4.0;

    const addWall = (w, h, d, x, y, z, mat = wallMat, parent = scene) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // Columns & Fascia Beams
    const pillarPositions = [[-8.05, -8.05], [8.05, -8.05], [-8.05, 8.05], [8.05, 8.05], [0, -8.05], [-8.05, 0]];
    pillarPositions.forEach(([px, pz]) => {
      addWall(0.42, wallH + 0.24, 0.42, px, (wallH + 0.24) / 2, pz, trimMat);
    });
    addWall(16.5, 0.22, 0.36, 0, wallH + 0.15, -8.05, trimMat);
    addWall(16.5, 0.22, 0.36, 0, wallH + 0.15, 8.05, trimMat);
    addWall(0.36, 0.22, 16.1, -8.05, wallH + 0.15, 0, trimMat);
    addWall(0.36, 0.22, 16.1, 8.05, wallH + 0.15, 0, trimMat);

    // Balcony Pergola Slats
    for (let i = 0; i < 9; i++) {
      addWall(7.6, 0.12, 0.16, 4.1, wallH + 0.12, -7.4 + i * 0.85, woodDoorMat);
    }

    const addPanoramicWindow = (x, y, z, w, h, rotY, parent = scene) => {
      const wg = new THREE.Group();
      wg.position.set(x, y, z);
      wg.rotation.y = rotY;
      addWall(w, 0.1, 0.30, 0, h / 2, 0, trimMat, wg);
      addWall(w, 0.1, 0.30, 0, -h / 2, 0, trimMat, wg);
      addWall(0.1, h - 0.2, 0.30, -w / 2 + 0.05, 0, 0, trimMat, wg);
      addWall(0.1, h - 0.2, 0.30, w / 2 - 0.05, 0, 0, trimMat, wg);
      addWall(0.06, h - 0.2, 0.28, 0, 0, 0, trimMat, wg);
      addWall(w - 0.22, h - 0.22, 0.05, 0, 0, 0, windowGlassMat, wg);
      addWall(0.48, h - 0.22, 0.14, -w / 2 + 0.36, 0, 0.22, curtainMat, wg);
      addWall(0.48, h - 0.22, 0.14, w / 2 - 0.36, 0, 0.22, curtainMat, wg);
      parent.add(wg);
    };

    const addOpenDoorway = (x, z, rotY) => {
      const doorGroup = new THREE.Group();
      doorGroup.position.set(x, 0, z);
      doorGroup.rotation.y = rotY;
      addWall(0.12, 2.75, 0.3, -0.98, 1.375, 0, woodDoorMat, doorGroup);
      addWall(0.12, 2.75, 0.3, 0.98, 1.375, 0, woodDoorMat, doorGroup);
      addWall(2.1, 0.14, 0.32, 0, 2.78, 0, woodDoorMat, doorGroup);

      const leafPivot = new THREE.Group();
      leafPivot.position.set(-0.9, 1.38, 0.1);
      leafPivot.rotation.y = 1.22;
      const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.48, 2.58, 0.07), woodDoorMat);
      leaf.position.set(0.74, 0, 0);
      leaf.castShadow = true;
      leafPivot.add(leaf);
      const handle = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.04, 0.16),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.85, roughness: 0.2 })
      );
      handle.position.set(1.32, 0, 0);
      leafPivot.add(handle);
      doorGroup.add(leafPivot);
      scene.add(doorGroup);
    };

    // Back Outer Wall (North)
    addWall(5.4, wallH, 0.24, -5.1, wallH / 2, -8);
    addWall(0.5, wallH, 0.24, -0.35, wallH / 2, -8);
    addWall(1.8, 0.85, 0.24, -1.5, 0.425, -8);
    addWall(1.8, 0.75, 0.24, -1.5, wallH - 0.375, -8);
    addPanoramicWindow(-1.5, 2.05, -8, 1.8, 2.4, 0);

    // Left Outer Wall (West)
    addWall(0.24, wallH, 2.2, -8, wallH / 2, -6.7);
    addWall(0.24, wallH, 10.4, -8, wallH / 2, 2.6);
    addWall(0.24, 0.85, 3.0, -8, 0.425, -4.1);
    addWall(0.24, 0.75, 3.0, -8, wallH - 0.375, -4.1);
    addPanoramicWindow(-8, 2.05, -4.1, 3.0, 2.4, Math.PI / 2);

    // Balcony Glass Railing
    addWall(7.5, 1.18, 0.06, 4.0, 0.68, -8, windowGlassMat);
    addWall(0.06, 1.18, 7.5, 8, 0.68, -4.0, windowGlassMat);
    addWall(7.6, 0.08, 0.16, 4.0, 1.30, -8, trimMat);
    addWall(0.16, 0.08, 7.6, 8, 1.30, -4.0, trimMat);
    [2.5, 5.2].forEach((px) => addWall(0.1, 1.25, 0.1, px, 0.68, -8, trimMat));
    [-5.2, -2.5].forEach((pz) => addWall(0.1, 1.25, 0.1, 8, 0.68, pz, trimMat));

    // =========================================================================
    // CROSS WALLS & LOGICAL OPEN PASSAGEWAYS
    // =========================================================================
    // 1. Divider between Bedroom & Living (Z = 0, X < 0)
    addWall(4.7, wallH, 0.22, -5.5, wallH / 2, 0);
    addWall(0.95, wallH, 0.22, -0.6, wallH / 2, 0);
    addWall(2.05, 1.2, 0.22, -2.1, wallH - 0.6, 0);
    addWall(15.6, 0.12, 0.24, 0, wallH + 0.06, 0, trimMat);
    addOpenDoorway(-2.1, 0, 0);

    // 2. Divider between Balcony & Kitchen (Z = 0, X > 0)
    // FIX: Doorway moved cleanly to X = 1.6, Z = 0 so it connects to the natural walkway corridor!
    // Solid wall on right (X = 2.6..8.0) accommodates the luxury L-counter and cooktop without blocking!
    addWall(0.65, wallH, 0.22, 0.35, wallH / 2, 0); // X = 0.025 to 0.675
    addWall(5.4, wallH, 0.22, 5.3, wallH / 2, 0);   // X = 2.6 to 8.0 (Solid backing for kitchen counter)
    addWall(2.0, 1.2, 0.22, 1.6, wallH - 0.6, 0);   // Lintel
    addOpenDoorway(1.6, 0, 0);                       // Completely clear doorway at X = 1.6!

    // 3. Divider between Bedroom & Balcony (X = 0, Z < 0)
    addWall(0.22, wallH, 2.8, 0, wallH / 2, -6.45);
    addWall(0.22, wallH, 2.8, 0, wallH / 2, -1.55);
    addWall(0.22, 1.2, 2.1, 0, wallH - 0.6, -4.0);
    addWall(0.24, 0.12, 15.6, 0, wallH + 0.08, 0, trimMat);
    addOpenDoorway(0, -4.0, Math.PI / 2);

    // 4. Divider between Living & Kitchen (X = 0, Z > 0)
    addWall(0.22, wallH, 2.45, 0, wallH / 2, 1.35);
    addWall(0.22, wallH, 2.45, 0, wallH / 2, 6.65);
    addWall(0.22, 1.0, 2.8, 0, wallH - 0.5, 4.0);
    addWall(0.3, 3.0, 0.12, 0, 1.5, 2.6, woodDoorMat);
    addWall(0.3, 3.0, 0.12, 0, 1.5, 5.4, woodDoorMat);
    addWall(0.32, 0.14, 2.9, 0, 3.0, 4.0, woodDoorMat);

    // Front & Right Cutaway Walls (First-Person view)
    const frontCutawayWallsGroup = new THREE.Group();
    addWall(1.6, wallH, 0.24, -7.0, wallH / 2, 8, wallMat, frontCutawayWallsGroup);
    addWall(1.6, wallH, 0.24, -1.0, wallH / 2, 8, wallMat, frontCutawayWallsGroup);
    addWall(4.4, 0.75, 0.24, -4.0, 0.375, 8, wallMat, frontCutawayWallsGroup);
    addWall(4.4, 0.75, 0.24, -4.0, wallH - 0.375, 8, wallMat, frontCutawayWallsGroup);
    addPanoramicWindow(-4.0, 2.0, 8, 4.4, 2.5, Math.PI, frontCutawayWallsGroup);
    addWall(7.6, wallH, 0.24, 4.0, wallH / 2, 8, wallMat, frontCutawayWallsGroup);
    addWall(0.24, wallH, 1.6, 8, wallH / 2, 1.0, wallMat, frontCutawayWallsGroup);
    addWall(0.24, wallH, 1.6, 8, wallH / 2, 7.0, wallMat, frontCutawayWallsGroup);
    addWall(0.24, 0.75, 4.4, 8, 0.375, 4.0, wallMat, frontCutawayWallsGroup);
    addWall(0.24, 0.75, 4.4, 8, wallH - 0.375, 4.0, wallMat, frontCutawayWallsGroup);
    addPanoramicWindow(8, 2.0, 4.0, 4.4, 2.5, -Math.PI / 2, frontCutawayWallsGroup);
    frontCutawayWallsGroup.visible = false;
    scene.add(frontCutawayWallsGroup);
    r.frontCutawayWallsGroup = frontCutawayWallsGroup;

    // Overview low cutaway curbs
    addWall(15.6, 0.20, 0.22, 0, 0.18, 8, trimMat);
    addWall(0.22, 0.20, 7.6, 8, 0.18, 4, trimMat);

    // Coffered Tray Ceiling Group (Mỗi phòng dùng material riêng để đồng bộ bật/tắt theo công tắc phòng)
    const ceilingGroup = new THREE.Group();
    const ceilingMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      bumpMap: textures.fabricBumpTex,
      bumpScale: 0.006,
      roughness: 0.9,
      side: THREE.DoubleSide
    });
    const roomCeilingEntries = [
      { key: 'bedroom', rx: -4, rz: -4 },
      { key: 'living', rx: -4, rz: 4 },
      { key: 'kitchen', rx: 4, rz: 4 }
    ];
    roomCeilingEntries.forEach(({ key, rx, rz }) => {
      const cSlab = new THREE.Mesh(new THREE.BoxGeometry(7.8, 0.10, 7.8), ceilingMat);
      cSlab.position.set(rx, wallH + 0.12, rz);
      ceilingGroup.add(cSlab);
      const roomCoveMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xf59e0b,
        emissiveIntensity: 0
      });
      const coveRing = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.04, 6.6), roomCoveMat);
      coveRing.position.set(rx, wallH + 0.03, rz);
      ceilingGroup.add(coveRing);
      r.roomAccentLights[key].push({
        mesh: coveRing,
        onIntensity: 1.6,
        offIntensity: 0
      });
      const innerPanel = new THREE.Mesh(new THREE.BoxGeometry(6.2, 0.04, 6.2), ceilingMat);
      innerPanel.position.set(rx, wallH - 0.03, rz);
      ceilingGroup.add(innerPanel);
    });
    ceilingGroup.visible = false;
    scene.add(ceilingGroup);
    r.ceilingGroup = ceilingGroup;

    // ============================================================================
    // LOGICALLY ARRANGED INTERIOR FURNITURE (NO BLOCKAGES, PROPER CLEARANCE)
    // ============================================================================
    const box = (w, h, d, color, x, y, z, roughness = 0.65, metalness = 0.05) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness, metalness })
      );
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };

    const fabricBox = (w, h, d, color, x, y, z, useOffset = false) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({
          color,
          bumpMap: textures.fabricBumpTex,
          bumpScale: 0.025,
          roughness: 0.92,
          metalness: 0.0,
          polygonOffset: useOffset,
          polygonOffsetFactor: useOffset ? -1 : 0,
          polygonOffsetUnits: useOffset ? -1 : 0
        })
      );
      m.position.set(x, y, z);
      m.castShadow = true;
      m.receiveShadow = true;
      scene.add(m);
      return m;
    };

    const glowStrip = (w, h, d, color, x, y, z, intensity = 1.4) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: intensity })
      );
      m.position.set(x, y, z);
      scene.add(m);
      return m;
    };

    // --- 1. PHÒNG NGỦ (Top-Left: -4, -4) ---
    // Acoustic headboard wall slats
    for (let s = 0; s < 14; s++) {
      box(0.14, 3.6, 0.08, 0x92400e, -7.2 + s * 0.28, 1.88, -7.80, 0.55);
    }
    const bedHeadLed = glowStrip(3.8, 0.06, 0.1, 0xfbbf24, -5.4, 3.72, -7.78, 0);
    r.roomAccentLights.bedroom.push({ mesh: bedHeadLed, onIntensity: 1.8, offIntensity: 0 });
    fabricBox(4.2, 0.03, 4.4, 0x334155, -5.4, 0.10, -4.9, true);

    // Bed Layers (Proper non-overlapping Y clearance)
    fabricBox(3.5, 0.26, 4.1, 0x1e293b, -5.4, 0.26, -5.2);
    const bedBaseLed = glowStrip(3.4, 0.04, 4.0, 0xf59e0b, -5.4, 0.11, -5.2, 0);
    r.roomAccentLights.bedroom.push({ mesh: bedBaseLed, onIntensity: 1.4, offIntensity: 0 });
    fabricBox(3.6, 1.55, 0.24, 0x334155, -5.4, 0.88, -7.2);
    fabricBox(3.2, 0.26, 3.7, 0xf8fafc, -5.4, 0.52, -5.15);
    fabricBox(3.24, 0.08, 2.35, 0x1d4ed8, -5.4, 0.69, -4.45);
    fabricBox(3.25, 0.05, 0.50, 0x93c5fd, -5.4, 0.755, -5.45);
    fabricBox(1.15, 0.18, 0.58, 0xffffff, -6.15, 0.75, -6.5);
    fabricBox(1.15, 0.18, 0.58, 0xffffff, -4.65, 0.75, -6.5);
    fabricBox(0.95, 0.16, 0.42, 0xfde68a, -6.15, 0.76, -5.95);
    fabricBox(0.95, 0.16, 0.42, 0xfde68a, -4.65, 0.76, -5.95);

    // Nightstand
    box(0.85, 0.55, 0.75, 0x451a03, -3.15, 0.36, -7.25, 0.5);
    const lampStand = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.12, 0.35, 16),
      new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.7, roughness: 0.2 })
    );
    lampStand.position.set(-3.15, 0.81, -7.25);
    scene.add(lampStand);
    const lampShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.26, 0.32, 20),
      new THREE.MeshStandardMaterial({ color: 0xfef3c7, emissive: 0xf59e0b, emissiveIntensity: 0 })
    );
    lampShade.position.set(-3.15, 1.05, -7.25);
    scene.add(lampShade);
    r.roomAccentLights.bedroom.push({ mesh: lampShade, onIntensity: 1.6, offIntensity: 0 });

    // Wardrobe positioned cleanly away from window (Z = -1.35, stops before window at Z = -2.6)
    box(1.05, 2.85, 2.2, 0x1e293b, -7.32, 1.52, -1.35, 0.45);
    box(0.04, 2.65, 1.02, 0xcbd5e1, -6.76, 1.52, -1.9, 0.25, 0.5);
    box(0.04, 2.65, 1.02, 0xcbd5e1, -6.76, 1.52, -0.8, 0.25, 0.5);

    // Framed Art
    box(0.04, 1.3, 1.9, 0x1e293b, -0.15, 2.25, -6.1);
    box(0.04, 1.15, 1.75, 0xf59e0b, -0.19, 2.25, -6.1, 0.35);

    // --- 2. PHÒNG KHÁCH (Bottom-Left: -4, 4) ---
    // Orient sofa to logically face the 75-inch TV wall (facing West)
    fabricBox(4.6, 0.03, 4.6, 0x44403c, -4.5, 0.10, 4.0, true);

    // Acoustic slats on TV wall (West wall)
    for (let s = 0; s < 16; s++) {
      box(0.08, 3.6, 0.14, 0x78350f, -7.80, 1.88, 1.8 + s * 0.28, 0.55);
    }
    // TV console & 75" Smart TV
    box(0.75, 0.46, 4.2, 0x1e293b, -7.38, 0.37, 4.0, 0.4);
    const tvConsoleLed = glowStrip(0.72, 0.04, 4.1, 0x38bdf8, -7.38, 0.11, 4.0, 0);
    r.roomAccentLights.living.push({ mesh: tvConsoleLed, onIntensity: 1.4, offIntensity: 0 });
    box(0.08, 1.85, 3.3, 0x090d16, -7.68, 1.85, 4.0, 0.15, 0.6);
    const tvScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.04, 1.74, 3.16),
      new THREE.MeshStandardMaterial({
        map: textures.tvTex,
        emissive: 0x38bdf8,
        emissiveMap: textures.tvTex,
        emissiveIntensity: 0.08,
        roughness: 0.15
      })
    );
    tvScreen.position.set(-7.61, 1.85, 4.0);
    scene.add(tvScreen);
    r.roomAccentLights.living.push({ mesh: tvScreen, onIntensity: 0.75, offIntensity: 0.08 });

    // L-Sofa facing West toward TV wall
    // Main back along X = -2.6 (Z = 2.4 to 5.6)
    fabricBox(1.15, 0.28, 3.8, 0x1e293b, -3.1, 0.26, 4.0);  // Sofa base
    fabricBox(0.24, 0.72, 3.8, 0x1e293b, -2.45, 0.76, 4.0); // Sofa backrest facing West
    fabricBox(1.05, 0.16, 1.15, 0x334155, -3.1, 0.48, 2.7); // Cushion 1
    fabricBox(1.05, 0.16, 1.15, 0x334155, -3.1, 0.48, 4.0); // Cushion 2
    fabricBox(1.05, 0.16, 1.15, 0x334155, -3.1, 0.48, 5.3); // Cushion 3
    // Chaise return along Z = 2.7 extending West
    fabricBox(1.5, 0.28, 1.15, 0x1e293b, -4.2, 0.26, 2.7);
    fabricBox(1.5, 0.16, 1.05, 0x334155, -4.2, 0.48, 2.7);
    // Accent pillows
    fabricBox(0.20, 0.42, 0.55, 0xd97706, -2.7, 0.77, 2.7);
    fabricBox(0.20, 0.42, 0.55, 0x0284c7, -2.7, 0.77, 4.0);
    fabricBox(0.20, 0.42, 0.55, 0x059669, -2.7, 0.77, 5.3);

    // Coffee table centered between Sofa and TV
    box(1.2, 0.08, 2.0, 0x78350f, -4.9, 0.44, 4.2, 0.3, 0.1);
    box(1.0, 0.32, 1.8, 0x1e293b, -4.9, 0.24, 4.2, 0.6);
    const orbLamp = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xfef08a, emissive: 0xf59e0b, emissiveIntensity: 0 })
    );
    orbLamp.position.set(-4.9, 0.62, 4.2);
    scene.add(orbLamp);
    r.roomAccentLights.living.push({ mesh: orbLamp, onIntensity: 1.5, offIntensity: 0 });

    // --- 3. PHÒNG BẾP & PHÒNG ĂN (Bottom-Right: 4, 4) ---
    // ARCHITECTURAL FIX:
    // Doorway to balcony is at X = 1.6, Z = 0 (completely clear corridor!).
    // L-counter is placed along the solid North wall (X = 3.0 to 7.5, Z = 0.5)
    // and East wall (X = 7.4, Z = 0.5 to 3.5).
    // Zero collision with any door! 1.4m clearance from walkway!

    // North counter section (Cooktop & Range Hood)
    box(4.4, 0.84, 0.85, 0xf8fafc, 5.2, 0.50, 0.55, 0.3); // Base
    box(4.5, 0.08, 0.92, 0x1e293b, 5.2, 0.96, 0.55, 0.2, 0.3); // Quartz countertop
    // Upper wall cabinets with under-cabinet warm LED
    box(3.8, 0.95, 0.55, 0xe2e8f0, 4.9, 2.75, 0.40, 0.35);
    const kitchenCabinetLed = glowStrip(3.7, 0.04, 0.12, 0xfef08a, 4.9, 2.25, 0.50, 0);
    r.roomAccentLights.kitchen.push({ mesh: kitchenCabinetLed, onIntensity: 2.2, offIntensity: 0 });

    // Induction cooktop at X = 4.8, Z = 0.55
    box(1.2, 0.04, 0.75, 0x090d16, 4.8, 1.02, 0.55, 0.15, 0.5);
    const burnerGlow1 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.20, 0.20, 0.03, 24),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0 })
    );
    burnerGlow1.position.set(4.5, 1.055, 0.55);
    scene.add(burnerGlow1);
    const burnerGlow2 = burnerGlow1.clone();
    burnerGlow2.material = burnerGlow1.material.clone();
    burnerGlow2.position.set(5.1, 1.055, 0.55);
    scene.add(burnerGlow2);
    r.roomAccentLights.kitchen.push({ mesh: burnerGlow1, onIntensity: 2.0, offIntensity: 0 });
    r.roomAccentLights.kitchen.push({ mesh: burnerGlow2, onIntensity: 2.0, offIntensity: 0 });

    // Range hood with 6-blade spinning exhaust turbine fan directly over cooktop
    const hoodGroup = new THREE.Group();
    hoodGroup.position.set(4.8, 2.65, 0.55);
    const hoodBody = new THREE.Mesh(
      new THREE.BoxGeometry(1.45, 0.3, 0.95),
      new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.25 })
    );
    hoodBody.userData.interact = { type: 'fan', label: 'Quạt hút mùi bếp' };
    r.interactables.push(hoodBody);
    hoodGroup.add(hoodBody);
    const chimney = new THREE.Mesh(
      new THREE.BoxGeometry(0.55, 1.2, 0.5),
      new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.7, roughness: 0.25 })
    );
    chimney.position.y = 0.75;
    hoodGroup.add(chimney);

    const fanBladesMesh = new THREE.Group();
    fanBladesMesh.position.set(0, -0.18, 0);
    const hub = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, emissiveIntensity: 0.9 })
    );
    hub.userData.interact = { type: 'fan', label: 'Quạt hút mùi bếp' };
    r.interactables.push(hub);
    fanBladesMesh.add(hub);
    for (let i = 0; i < 6; i++) {
      const blade = new THREE.Mesh(
        new THREE.BoxGeometry(0.44, 0.025, 0.13),
        new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x0284c7, emissiveIntensity: 0.5 })
      );
      blade.rotation.y = (i * Math.PI) / 3;
      blade.position.y = (i % 2) * 0.006;
      blade.userData.interact = { type: 'fan', label: 'Quạt hút mùi bếp' };
      r.interactables.push(blade);
      fanBladesMesh.add(blade);
    }
    hoodGroup.add(fanBladesMesh);
    scene.add(hoodGroup);
    r.fanBladesMesh = fanBladesMesh;

    // East counter section (Sink & Refrigerator)
    box(0.85, 0.84, 2.2, 0xf8fafc, 7.35, 0.50, 2.1, 0.3);
    box(0.92, 0.08, 2.3, 0x1e293b, 7.35, 0.96, 2.1, 0.2, 0.3);
    // Undermount stainless sink
    box(0.65, 0.04, 0.95, 0x64748b, 7.35, 1.02, 1.9, 0.2, 0.85);

    // French Refrigerator at X = 7.35, Z = 3.4
    box(0.95, 2.35, 1.05, 0x334155, 7.35, 1.26, 3.4, 0.25, 0.75);
    box(0.04, 0.9, 0.04, 0x94a3b8, 6.82, 1.5, 3.15, 0.2, 0.9);
    box(0.04, 0.9, 0.04, 0x94a3b8, 6.82, 1.5, 3.65, 0.2, 0.9);

    // Dining area (Spacious, open, beautiful)
    box(2.2, 0.08, 1.3, 0x92400e, 4.0, 0.84, 5.2, 0.4);
    [[-0.9, -0.5], [0.9, -0.5], [-0.9, 0.5], [0.9, 0.5]].forEach(([dx, dz]) => {
      box(0.09, 0.72, 0.09, 0x1e293b, 4.0 + dx, 0.44, 5.2 + dz, 0.5);
    });
    // 4 Dining Chairs
    [[3.3, 4.3, 0], [4.7, 4.3, 0], [3.3, 6.1, Math.PI], [4.7, 6.1, Math.PI]].forEach(([cx, cz, crot]) => {
      fabricBox(0.48, 0.08, 0.48, 0x334155, cx, 0.50, cz);
      box(0.40, 0.38, 0.40, 0x1e293b, cx, 0.27, cz, 0.6);
      const backZ = crot === 0 ? cz - 0.20 : cz + 0.20;
      fabricBox(0.48, 0.44, 0.08, 0x334155, cx, 0.76, backZ);
    });

    // --- 4. BAN CÔNG (Top-Right: 4, -4) ---
    // Comfortable outdoor setup
    fabricBox(1.4, 0.32, 1.4, 0x334155, 4.5, 0.26, -4.5);
    fabricBox(1.4, 0.65, 0.24, 0x1e293b, 4.5, 0.62, -5.25);
    fabricBox(0.75, 0.36, 0.2, 0x38bdf8, 4.5, 0.62, -4.98);
    const bTable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.65, 0.65, 0.06, 24),
      new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.4 })
    );
    bTable.position.set(6.2, 0.58, -4.5);
    scene.add(bTable);
    const bLeg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.22, 0.48, 16),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    bLeg.position.set(6.2, 0.32, -4.5);
    scene.add(bLeg);

    const addPlant = (x, z, scale = 1.0) => {
      const pg = new THREE.Group();
      pg.position.set(x, 0, z);
      pg.scale.setScalar(scale);
      const pot = new THREE.Mesh(
        new THREE.CylinderGeometry(0.42, 0.3, 0.62, 20),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 })
      );
      pot.position.y = 0.35;
      pot.castShadow = true;
      pg.add(pot);
      const soil = new THREE.Mesh(
        new THREE.CylinderGeometry(0.38, 0.38, 0.05, 16),
        new THREE.MeshStandardMaterial({ color: 0x292524 })
      );
      soil.position.y = 0.65;
      pg.add(soil);
      const leafMat = new THREE.MeshStandardMaterial({
        color: 0x16a34a,
        bumpMap: textures.fabricBumpTex,
        bumpScale: 0.03,
        roughness: 0.65
      });
      for (let l = 0; l < 6; l++) {
        const angle = (l * Math.PI) / 3;
        const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 12), leafMat);
        leaf.scale.set(1.25, 0.35, 0.7);
        leaf.position.set(Math.cos(angle) * 0.32, 0.92 + (l % 2) * 0.18, Math.sin(angle) * 0.32);
        leaf.rotation.y = -angle;
        leaf.rotation.z = 0.4;
        leaf.castShadow = true;
        pg.add(leaf);
      }
      const topLeaf = new THREE.Mesh(new THREE.SphereGeometry(0.35, 14, 14), leafMat);
      topLeaf.position.set(0, 1.22, 0);
      pg.add(topLeaf);
      scene.add(pg);
    };
    addPlant(1.6, -6.7, 1.15);
    addPlant(6.7, -6.7, 1.2);
    addPlant(6.7, -1.6, 1.0);
    addPlant(-6.7, 6.7, 1.15);

    // ============================================================================
    // LIGHTING FIXTURES, 3D WALL SWITCHES, KITCHEN FAN PANEL & WALL THERMOMETER
    // ============================================================================
    r.interactables = r.interactables || [];

    const createTextPlateTexture = (title, subtitle, bg = '#f8fafc', fg = '#0f172a', accent = '#f59e0b') => {
      const c = document.createElement('canvas');
      c.width = 160;
      c.height = 96;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 160, 96);
      // Biểu tượng bóng đèn khắc trên mặt công tắc
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(28, 36, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fg;
      ctx.fillRect(23, 49, 10, 7);
      ctx.font = 'bold 19px sans-serif';
      ctx.fillText(title, 50, 38);
      ctx.fillStyle = '#475569';
      ctx.font = 'bold 14px sans-serif';
      ctx.fillText(subtitle, 50, 64);
      return new THREE.CanvasTexture(c);
    };

    const createFanKeyTexture = (text, bg = '#334155', fg = '#f8fafc') => {
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, 64, 64);
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 4;
      ctx.strokeRect(2, 2, 60, 60);
      ctx.fillStyle = fg;
      ctx.font = 'bold 22px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(text, 32, 33);
      return new THREE.CanvasTexture(c);
    };

    Object.keys(ROOM_CONFIG).forEach((key) => {
      const cfg = ROOM_CONFIG[key];
      const fixture = new THREE.Mesh(
        new THREE.CylinderGeometry(0.45, 0.55, 0.14, 24),
        new THREE.MeshStandardMaterial({
          color: 0x475569,
          emissive: 0x000000,
          emissiveIntensity: 0
        })
      );
      fixture.position.copy(cfg.lightPos);
      fixture.userData.interact = {
        type: 'light',
        method: cfg.toggleMethod,
        lightKey: cfg.lightKey,
        label: `Đèn ${cfg.name}`
      };
      r.interactables.push(fixture);
      scene.add(fixture);
      r.roomBulbMeshes[key] = fixture;

      // Đèn trần chính chiếu sáng mạnh khi BẬT
      const pLight = new THREE.PointLight(0xfff7ed, 0, 18, 1.15);
      pLight.position.set(cfg.lightPos.x, cfg.lightPos.y - 0.25, cfg.lightPos.z);
      pLight.castShadow = false;
      scene.add(pLight);
      r.roomPointLights[key] = pLight;

      // Đèn tán xạ trung tâm (Y = 2.35) xóa bóng tối góc khuất khi BẬT đèn
      const fillLight = new THREE.PointLight(0xffedd5, 0, 16, 1.2);
      fillLight.position.set(cfg.lightPos.x, 2.35, cfg.lightPos.z);
      fillLight.castShadow = false;
      scene.add(fillLight);
      r.roomFillLights[key] = fillLight;

      // Mô hình Công tắc điện 3D gắn nổi trên tường (Wall Switch Box)
      const swGroup = new THREE.Group();
      swGroup.position.copy(cfg.switchPos);
      swGroup.rotation.y = cfg.switchRotY || 0;

      const swInteractMeta = {
        type: 'light',
        method: cfg.toggleMethod,
        lightKey: cfg.lightKey,
        label: `Công tắc ${cfg.name}`
      };

      const swTrim = new THREE.Mesh(
        new THREE.BoxGeometry(0.36, 0.44, 0.03),
        new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.45, metalness: 0.2 })
      );
      swTrim.userData.interact = swInteractMeta;
      r.interactables.push(swTrim);
      swGroup.add(swTrim);

      const swPlate = new THREE.Mesh(
        new THREE.BoxGeometry(0.31, 0.39, 0.045),
        new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.3 })
      );
      swPlate.position.z = 0.008;
      swPlate.userData.interact = swInteractMeta;
      r.interactables.push(swPlate);
      swGroup.add(swPlate);

      const labelTex = createTextPlateTexture('ĐÈN', cfg.name.replace('PHÒNG ', ''));
      const swDecal = new THREE.Mesh(
        new THREE.PlaneGeometry(0.24, 0.14),
        new THREE.MeshBasicMaterial({ map: labelTex })
      );
      swDecal.position.set(-0.02, 0.095, 0.032);
      swDecal.userData.interact = swInteractMeta;
      r.interactables.push(swDecal);
      swGroup.add(swDecal);

      // Cần gạt cơ 3D nghiêng lên/xuống theo trạng thái ON/OFF
      const swLever = new THREE.Mesh(
        new THREE.BoxGeometry(0.15, 0.14, 0.045),
        new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.1 })
      );
      swLever.position.set(0, -0.06, 0.032);
      swLever.rotation.x = 0.32;
      swLever.userData.interact = swInteractMeta;
      r.interactables.push(swLever);
      swGroup.add(swLever);
      r.wallSwitchLevers[key] = swLever;

      // Đèn LED báo trạng thái ngay trên mặt công tắc
      const swLed = new THREE.Mesh(
        new THREE.SphereGeometry(0.028, 12, 12),
        new THREE.MeshStandardMaterial({
          color: 0x64748b,
          emissive: 0x000000,
          emissiveIntensity: 0
        })
      );
      swLed.position.set(0.105, 0.135, 0.033);
      swLed.userData.interact = swInteractMeta;
      r.interactables.push(swLed);
      swGroup.add(swLed);
      r.wallSwitchLeds[key] = swLed;

      scene.add(swGroup);
    });

    // Bảng điều khiển Quạt hút 3D gắn tường tại Phòng bếp (4 nút: Tắt - 1 - 2 - Max)
    const fanPanelGroup = new THREE.Group();
    fanPanelGroup.position.set(0.13, 1.45, 1.32);
    fanPanelGroup.rotation.y = Math.PI / 2;

    const fanHousing = new THREE.Mesh(
      new THREE.BoxGeometry(0.62, 0.40, 0.045),
      new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.35 })
    );
    fanPanelGroup.add(fanHousing);

    const fanHeaderTex = createTextPlateTexture('QUẠT', 'BẾP PWM', '#0f172a', '#e2e8f0', '#38bdf8');
    const fanHeaderMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.46, 0.12),
      new THREE.MeshBasicMaterial({ map: fanHeaderTex })
    );
    fanHeaderMesh.position.set(0, 0.115, 0.025);
    fanPanelGroup.add(fanHeaderMesh);

    const fanKeySpecs = [
      { lvl: 0, label: 'TẮT', x: -0.21 },
      { lvl: 1, label: '1', x: -0.07 },
      { lvl: 2, label: '2', x: 0.07 },
      { lvl: 3, label: 'MAX', x: 0.21 }
    ];
    fanKeySpecs.forEach((item) => {
      const btnInteract = { type: 'fan_level', level: item.lvl, label: 'Quạt bếp' };
      const keyTex = createFanKeyTexture(item.label);
      const capMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.115, 0.13, 0.036),
        new THREE.MeshStandardMaterial({ map: keyTex, roughness: 0.35 })
      );
      capMesh.position.set(item.x, -0.055, 0.028);
      capMesh.userData.interact = btnInteract;
      r.interactables.push(capMesh);
      fanPanelGroup.add(capMesh);
      r.fanButtonCaps[item.lvl] = capMesh;

      const ledMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.095, 0.022, 0.02),
        new THREE.MeshStandardMaterial({
          color: 0x475569,
          emissive: 0x000000,
          emissiveIntensity: 0
        })
      );
      ledMesh.position.set(item.x, 0.03, 0.027);
      ledMesh.userData.interact = btnInteract;
      r.interactables.push(ledMesh);
      fanPanelGroup.add(ledMesh);
      r.fanButtonLeds[item.lvl] = ledMesh;
    });
    scene.add(fanPanelGroup);

    const buzzerBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.22, 0.28, 0.16, 20),
      new THREE.MeshStandardMaterial({ color: 0xef4444, emissive: 0xdc2626, emissiveIntensity: 0.2 })
    );
    buzzerBeaconMesh.position.set(0.3, 3.1, 0.3);
    buzzerBeaconMesh.userData.interact = { type: 'alarm', label: 'Còi báo cháy' };
    r.interactables.push(buzzerBeaconMesh);
    scene.add(buzzerBeaconMesh);
    r.buzzerBeaconMesh = buzzerBeaconMesh;

    const buzzerPointLight = new THREE.PointLight(0xef4444, 0, 14);
    buzzerPointLight.position.set(0.5, 2.9, 0.5);
    scene.add(buzzerPointLight);
    r.buzzerPointLight = buzzerPointLight;

    // 3D Wall Smart Thermometer & Sensor Display (Phòng khách / Hành lang)
    const thermoCanvas = document.createElement('canvas');
    thermoCanvas.width = 256;
    thermoCanvas.height = 160;
    const thermoTex = new THREE.CanvasTexture(thermoCanvas);
    r.thermoCanvas = thermoCanvas;
    r.thermoTex = thermoTex;

    const thermoFrame = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.42, 0.62),
      new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.35, metalness: 0.5 })
    );
    thermoFrame.position.set(-0.14, 1.68, 1.95);
    thermoFrame.userData.interact = { type: 'thermometer', label: 'Nhiệt kế DHT11 & LDR' };
    r.interactables.push(thermoFrame);
    scene.add(thermoFrame);

    const thermoScreen = new THREE.Mesh(
      new THREE.PlaneGeometry(0.54, 0.34),
      new THREE.MeshBasicMaterial({ map: thermoTex })
    );
    thermoScreen.rotation.y = -Math.PI / 2;
    thermoScreen.position.set(-0.185, 1.68, 1.95);
    thermoScreen.userData.interact = { type: 'thermometer', label: 'Nhiệt kế DHT11 & LDR' };
    r.interactables.push(thermoScreen);
    scene.add(thermoScreen);

    // ============================================================================
    // 3D PROJECTED HOTSPOTS (CHỈ GIỮ NHÃN PHÒNG KHI XEM TỔNG QUAN)
    // ============================================================================
    const layer = hotspotsLayerRef.current;
    if (layer) {
      layer.innerHTML = '';
      r.hotspotItems = [];

      Object.keys(ROOM_CONFIG).forEach((key) => {
        const cfg = ROOM_CONFIG[key];

        // Overview Room Entry & Status Badge
        const badgeEl = document.createElement('div');
        badgeEl.className = 'hotspot-3d';
        badgeEl.innerHTML = `
          <div class="glass-panel px-3 py-1.5 rounded-2xl flex flex-col items-center gap-1 border border-slate-600/60 shadow-xl cursor-default">
            <div class="flex items-center gap-2">
              <span id="hs-dot-${key}" class="w-2 h-2 rounded-full bg-slate-500"></span>
              <span class="text-[11px] font-bold tracking-wider text-white">${cfg.name}</span>
              <button id="hs-state-${key}" class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 hover:opacity-80 transition cursor-pointer pointer-events-auto">
                OFF
              </button>
            </div>
            <button id="hs-enter-${key}" class="w-full py-1 px-2.5 rounded-lg bg-sky-500/90 hover:bg-sky-400 text-white font-semibold text-[10px] flex items-center justify-center gap-1 transition shadow cursor-pointer pointer-events-auto">
              <span>🚶 Bước vào phòng (360°)</span>
            </button>
          </div>
        `;
        layer.appendChild(badgeEl);

        const enterBtn = badgeEl.querySelector(`#hs-enter-${key}`);
        if (enterBtn) {
          enterBtn.onclick = (e) => {
            e.stopPropagation();
            callbacksRef.current.setViewMode(key);
          };
        }
        const stateBtn = badgeEl.querySelector(`#hs-state-${key}`);
        if (stateBtn) {
          stateBtn.onclick = (e) => {
            e.stopPropagation();
            const reported = callbacksRef.current.twinData?.reported || {};
            const isCurrentlyOn = reported[cfg.lightKey] === 1;
            callbacksRef.current.onToggle(cfg.toggleMethod, !isCurrentlyOn);
          };
        }

        r.hotspotItems.push({ type: 'overview-badge', room: key, pos: cfg.badgePos, el: badgeEl });
      });
    }

    // ============================================================================
    // POINTER, RAYCASTER & KEYBOARD WALKTHROUGH CONTROLS
    // ============================================================================
    const dom = renderer.domElement;
    dom.style.touchAction = 'none';
    dom.style.userSelect = 'none';
    dom.style.webkitUserSelect = 'none';
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const activePointers = new Map();
    let prevPinchDist = null;

    const triggerToast = (msg) => {
      setWalkToast(msg);
      if (r.toastTimer) clearTimeout(r.toastTimer);
      r.toastTimer = setTimeout(() => setWalkToast(''), 2400);
    };

    const handle3DInteract = (clientX, clientY) => {
      const rect = dom.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(pointerNdc, r.camera);
      const hits = raycaster.intersectObjects(r.interactables || [], false);
      if (!hits.length) return;

      const meta = hits[0].object?.userData?.interact;
      if (!meta) return;

      const reported = callbacksRef.current.twinData?.reported || {};

      if (meta.type === 'light') {
        const isOn = reported[meta.lightKey] === 1;
        callbacksRef.current.onToggle(meta.method, !isOn);
        triggerToast(`${meta.label}: ${!isOn ? 'BẬT' : 'TẮT'}`);
      } else if (meta.type === 'fan_level') {
        const spdLabels = ['Tắt', 'Mức 1', 'Mức 2', 'Turbo (Max)'];
        callbacksRef.current.onToggle('setFan', meta.level);
        triggerToast(`${meta.label}: ${spdLabels[meta.level] || meta.level}`);
      } else if (meta.type === 'fan') {
        const curSpd =
          reported.fan_speed !== undefined
            ? reported.fan_speed
            : reported.fan_kitchen
            ? 3
            : 0;
        const nextSpd = (curSpd + 1) % 4;
        const spdLabels = ['Tắt', 'Mức 1', 'Mức 2', 'Turbo'];
        callbacksRef.current.onToggle('setFan', nextSpd);
        triggerToast(`${meta.label}: ${spdLabels[nextSpd]}`);
      } else if (meta.type === 'alarm') {
        const isAlarmOn = reported.fire_alarm === 1;
        callbacksRef.current.onToggle('setAlarm', !isAlarmOn);
        triggerToast(`${meta.label}: ${!isAlarmOn ? 'BẬT' : 'TẮT'}`);
      } else if (meta.type === 'thermometer') {
        const t = Number(reported.temperature ?? 27.8).toFixed(1);
        const h = Number(reported.humidity ?? 66).toFixed(0);
        const l = Number(reported.light_level ?? 10);
        triggerToast(`🌡️ ${t}°C  •  💧 ${h}%  •  ☀️ Ánh sáng ${l}%`);
      }
    };

    const onPointerDown = (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 1) {
        r.isPointerDown = true;
        r.prevPointer.x = e.clientX;
        r.prevPointer.y = e.clientY;
        r.pointerDownPos.x = e.clientX;
        r.pointerDownPos.y = e.clientY;
        r.pointerDragDist = 0;
        prevPinchDist = null;
      } else if (activePointers.size === 2) {
        // Bắt đầu pinch-to-zoom 2 ngón
        r.isPointerDown = false;
        r.pointerDragDist = 999;
        const pts = Array.from(activePointers.values());
        prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onPointerUp = (e) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        prevPinchDist = null;
      }
      if (!r.isPointerDown) return;
      r.isPointerDown = false;
      // Phân biệt click ngắn (< 6px) với thao tác kéo xoay camera
      if (r.pointerDragDist < 6) {
        handle3DInteract(e.clientX, e.clientY);
      }
    };

    const onPointerMove = (e) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      // Thao tác 2 ngón phóng to / thu nhỏ (Pinch-to-Zoom)
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (prevPinchDist !== null) {
          const delta = prevPinchDist - dist;
          if (r.currentMode === 'overview' || r.currentMode === 'top') {
            r.targetSpherical.radius = Math.max(10, Math.min(42, r.targetSpherical.radius + delta * 0.045));
          } else {
            r.targetCameraFov = Math.max(52, Math.min(88, r.targetCameraFov + delta * 0.06));
          }
        }
        prevPinchDist = dist;
        return;
      }

      if (!r.isPointerDown) return;
      const dx = e.clientX - r.prevPointer.x;
      const dy = e.clientY - r.prevPointer.y;
      r.prevPointer.x = e.clientX;
      r.prevPointer.y = e.clientY;
      r.pointerDragDist += Math.hypot(dx, dy);

      if (r.currentMode === 'overview' || r.currentMode === 'top') {
        r.targetSpherical.theta -= dx * 0.007;
        r.targetSpherical.phi = Math.max(0.1, Math.min(Math.PI / 2.2, r.targetSpherical.phi - dy * 0.006));
      } else {
        r.targetFpYaw -= dx * 0.0055;
        r.targetFpPitch = Math.max(-Math.PI / 3, Math.min(Math.PI / 3.2, r.targetFpPitch - dy * 0.005));
      }
    };

    const onWheel = (e) => {
      if (r.currentMode === 'overview' || r.currentMode === 'top') {
        r.targetSpherical.radius = Math.max(11, Math.min(42, r.targetSpherical.radius + e.deltaY * 0.015));
      } else {
        r.targetCameraFov = Math.max(55, Math.min(88, r.targetCameraFov + e.deltaY * 0.02));
      }
    };

    const onKeyDown = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      r.keysPressed[e.code] = true;
    };

    const onKeyUp = (e) => {
      r.keysPressed[e.code] = false;
    };

    // Kiểm tra va chạm tường bao ngoài & vách ngăn chữ thập (chỉ mở thông 4 ô cửa)
    const isWallCollision = (x, z, margin = 0.55) => {
      if (x < -7.35 || x > 7.35 || z < -7.35 || z > 7.35) {
        return true;
      }
      // Vách ngăn ngang Z = 0 (Phòng ngủ/Phòng khách & Ban công/Phòng bếp)
      if (Math.abs(z) < margin) {
        const inBedLivingDoor = x >= -2.75 && x <= -1.45;
        const inKitchenBalconyDoor = x >= 0.95 && x <= 2.25;
        if (!inBedLivingDoor && !inKitchenBalconyDoor) return true;
      }
      // Vách ngăn dọc X = 0 (Phòng ngủ/Ban công & Phòng khách/Phòng bếp)
      if (Math.abs(x) < margin) {
        const inBedBalconyDoor = z >= -4.65 && z <= -3.35;
        const inLivingKitchenDoor = z >= 2.95 && z <= 5.05;
        if (!inBedBalconyDoor && !inLivingKitchenDoor) return true;
      }
      return false;
    };

    const getRoomFromCoords = (x, z) => {
      if (x < 0 && z >= 0) return 'PHÒNG KHÁCH';
      if (x < 0 && z < 0) return 'PHÒNG NGỦ';
      if (x >= 0 && z >= 0) return 'PHÒNG BẾP';
      return 'BAN CÔNG';
    };

    dom.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    window.addEventListener('pointermove', onPointerMove);
    dom.addEventListener('wheel', onWheel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    const onWindowResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
      if (!container || !r.camera || !r.renderer) return;
      r.camera.aspect = container.clientWidth / container.clientHeight;
      r.camera.updateProjectionMatrix();
      r.renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onWindowResize);

    // ============================================================================
    // MAIN RENDER LOOP
    // ============================================================================
    const animate = () => {
      r.animFrameId = requestAnimationFrame(animate);

      // Camera FOV transition
      if (Math.abs(r.camera.fov - r.targetCameraFov) > 0.05) {
        r.camera.fov += (r.targetCameraFov - r.camera.fov) * 0.1;
        r.camera.updateProjectionMatrix();
      }

      // Shimmering Pool Water
      if (r.poolWaterMesh) {
        r.poolWaterMesh.position.y = 0.02 + Math.sin(Date.now() * 0.002) * 0.004;
      }

      // Rotating Kitchen Exhaust Fan
      const curFanSpeed = callbacksRef.current.twinData?.reported?.fan_speed || (callbacksRef.current.twinData?.reported?.fan_kitchen ? 3 : 0);
      if (r.fanBladesMesh && curFanSpeed > 0) {
        const speeds = [0, 0.08, 0.22, 0.45];
        r.fanBladesMesh.rotation.y += speeds[curFanSpeed] || 0.1;
      }

      // Buzzer Alarm Beacon Pulse
      const isAlarm =
        callbacksRef.current.twinData?.reported?.fire_alarm === 1 ||
        callbacksRef.current.twinData?.mismatch?.detected;
      if (r.buzzerPointLight && r.buzzerBeaconMesh) {
        if (isAlarm) {
          const pulse = (Math.sin(Date.now() * 0.012) + 1) * 1.4;
          r.buzzerPointLight.intensity = pulse;
          r.buzzerBeaconMesh.material.emissiveIntensity = pulse;
        } else {
          r.buzzerPointLight.intensity = 0;
          r.buzzerBeaconMesh.material.emissiveIntensity = 0.15;
        }
      }

      // Auto-rotation in overview mode if enabled
      if (callbacksRef.current.autoRotate && (r.currentMode === 'overview' || r.currentMode === 'top')) {
        r.targetSpherical.theta += 0.0025;
      }

      // Camera movement
      if (r.currentMode === 'overview' || r.currentMode === 'top') {
        r.orbitSpherical.radius += (r.targetSpherical.radius - r.orbitSpherical.radius) * 0.08;
        r.orbitSpherical.phi += (r.targetSpherical.phi - r.orbitSpherical.phi) * 0.08;
        r.orbitSpherical.theta += (r.targetSpherical.theta - r.orbitSpherical.theta) * 0.08;
        r.orbitTarget.lerp(r.targetOrbitCenter, 0.08);

        const x = r.orbitTarget.x + r.orbitSpherical.radius * Math.sin(r.orbitSpherical.phi) * Math.sin(r.orbitSpherical.theta);
        const y = r.orbitTarget.y + r.orbitSpherical.radius * Math.cos(r.orbitSpherical.phi);
        const z = r.orbitTarget.z + r.orbitSpherical.radius * Math.sin(r.orbitSpherical.phi) * Math.cos(r.orbitSpherical.theta);

        r.camera.position.set(x, y, z);
        r.camera.lookAt(r.orbitTarget);
      } else {
        const walkSpeed = 0.075;
        const forward = new THREE.Vector3(Math.sin(r.fpYaw), 0, Math.cos(r.fpYaw));
        const screenRight = new THREE.Vector3(-Math.cos(r.fpYaw), 0, Math.sin(r.fpYaw));

        const moveVec = new THREE.Vector3(0, 0, 0);
        if (r.keysPressed['KeyW'] || r.keysPressed['ArrowUp']) moveVec.add(forward);
        if (r.keysPressed['KeyS'] || r.keysPressed['ArrowDown']) moveVec.sub(forward);
        if (r.keysPressed['KeyD'] || r.keysPressed['ArrowRight']) moveVec.add(screenRight);
        if (r.keysPressed['KeyA'] || r.keysPressed['ArrowLeft']) moveVec.sub(screenRight);

        // Cộng thêm lực từ phím/joystick ảo trên Mobile App
        if (Math.abs(r.virtualMove.y) > 0.05) {
          moveVec.addScaledVector(forward, r.virtualMove.y);
        }
        if (Math.abs(r.virtualMove.x) > 0.05) {
          moveVec.addScaledVector(screenRight, r.virtualMove.x);
        }

        if (moveVec.lengthSq() > 0.0001) {
          if (moveVec.length() > 1) moveVec.normalize();
          const candX = r.targetFpPosition.x + moveVec.x * walkSpeed;
          const candZ = r.targetFpPosition.z + moveVec.z * walkSpeed;

          // Tách kiểm tra va chạm độc lập theo từng trục X và Z để trượt mượt dọc tường
          if (!isWallCollision(candX, r.targetFpPosition.z, 0.55)) {
            r.targetFpPosition.x = candX;
          }
          if (!isWallCollision(r.targetFpPosition.x, candZ, 0.55)) {
            r.targetFpPosition.z = candZ;
          }
          r.targetFpPosition.y = 1.62;
        }

        r.fpPosition.lerp(r.targetFpPosition, 0.14);
        r.fpPosition.y = 1.62;
        r.fpYaw += (r.targetFpYaw - r.fpYaw) * 0.14;
        r.fpPitch += (r.targetFpPitch - r.fpPitch) * 0.14;

        // Cập nhật tên phòng hiện tại tự động theo tọa độ (X, Z)
        const detectedRoom = getRoomFromCoords(r.fpPosition.x, r.fpPosition.z);
        if (detectedRoom !== r.lastReportedRoom) {
          r.lastReportedRoom = detectedRoom;
          callbacksRef.current.onRoomChange?.(detectedRoom);
        }

        r.camera.position.copy(r.fpPosition);
        const lookDir = new THREE.Vector3(
          Math.sin(r.fpYaw) * Math.cos(r.fpPitch),
          Math.sin(r.fpPitch),
          Math.cos(r.fpYaw) * Math.cos(r.fpPitch)
        );
        r.camera.lookAt(r.fpPosition.clone().add(lookDir));
      }

      // Project 3D Hotspots (Chỉ hiện nhãn phòng ở chế độ overview / top)
      if (container) {
        const widthHalf = container.clientWidth / 2;
        const heightHalf = container.clientHeight / 2;
        const isOverview = r.currentMode === 'overview' || r.currentMode === 'top';

        r.hotspotItems.forEach((item) => {
          const shouldShow = isOverview && item.type === 'overview-badge';

          if (!shouldShow) {
            item.el.style.display = 'none';
            return;
          }

          const projected = item.pos.clone().project(r.camera);
          if (projected.z > 1) {
            item.el.style.display = 'none';
            return;
          }

          const x = projected.x * widthHalf + widthHalf;
          const y = -(projected.y * heightHalf) + heightHalf;
          item.el.style.display = 'block';
          item.el.style.left = `${x}px`;
          item.el.style.top = `${y}px`;
        });
      }

      renderer.render(scene, camera);
    };

    animate();

    return () => {
      if (r.animFrameId) cancelAnimationFrame(r.animFrameId);
      dom.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
      window.removeEventListener('pointermove', onPointerMove);
      dom.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onWindowResize);
      renderer.dispose();
      if (container) container.innerHTML = '';
    };
  }, [createProceduralTextures]);

  // Reactive viewMode updater
  useEffect(() => {
    const r = threeRefs.current;
    if (!r.scene || !r.camera) return;

    const prevMode = r.currentMode;
    r.currentMode = viewMode;
    const isIndoorMode = (m) =>
      ['walkthrough', 'walk', 'living', 'bedroom', 'kitchen', 'balcony'].includes(m);

    if (viewMode === 'overview') {
      if (r.ceilingGroup) r.ceilingGroup.visible = false;
      if (r.frontCutawayWallsGroup) r.frontCutawayWallsGroup.visible = false;
      if (r.ambientLight) r.ambientLight.intensity = 0.06;
      if (r.hemiLight) r.hemiLight.intensity = 0.08;
      if (r.dirLight) r.dirLight.intensity = 0.14;
      r.targetCameraFov = 46;
      r.targetOrbitCenter.set(0, 1.0, 0);
      r.targetSpherical = { radius: 24.5, phi: Math.PI / 3.05, theta: Math.PI / 4.2 };
    } else if (viewMode === 'top') {
      if (r.ceilingGroup) r.ceilingGroup.visible = false;
      if (r.frontCutawayWallsGroup) r.frontCutawayWallsGroup.visible = false;
      if (r.ambientLight) r.ambientLight.intensity = 0.06;
      if (r.hemiLight) r.hemiLight.intensity = 0.08;
      if (r.dirLight) r.dirLight.intensity = 0.14;
      r.targetCameraFov = 46;
      r.targetOrbitCenter.set(0, 0, 0);
      r.targetSpherical = { radius: 26, phi: 0.06, theta: 0 };
    } else if (viewMode === 'walkthrough' || viewMode === 'walk') {
      if (r.ceilingGroup) r.ceilingGroup.visible = true;
      if (r.frontCutawayWallsGroup) r.frontCutawayWallsGroup.visible = true;
      if (r.ambientLight) r.ambientLight.intensity = 0.02;
      if (r.hemiLight) r.hemiLight.intensity = 0.025;
      if (r.dirLight) r.dirLight.intensity = 0.05;
      r.targetCameraFov = 74;
      // Nếu đang đứng trong bất kỳ phòng nào trước đó, GIỮ NGUYÊN vị trí & góc nhìn hiện tại
      if (!isIndoorMode(prevMode)) {
        r.targetFpPosition.set(-1.4, 1.62, 5.4);
        r.fpPosition.set(-1.4, 1.62, 5.4);
        r.targetFpYaw = -2.15;
        r.fpYaw = -2.15;
        r.targetFpPitch = -0.02;
        r.fpPitch = -0.02;
        r.lastReportedRoom = 'PHÒNG KHÁCH';
        callbacksRef.current.onRoomChange?.('PHÒNG KHÁCH');
      }
    } else if (ROOM_CONFIG[viewMode]) {
      const cfg = ROOM_CONFIG[viewMode];
      if (r.ceilingGroup) r.ceilingGroup.visible = true;
      if (r.frontCutawayWallsGroup) r.frontCutawayWallsGroup.visible = true;
      if (r.ambientLight) r.ambientLight.intensity = 0.02;
      if (r.hemiLight) r.hemiLight.intensity = 0.025;
      if (r.dirLight) r.dirLight.intensity = 0.05;
      r.targetCameraFov = 76;
      r.targetFpPosition.copy(cfg.center);
      r.targetFpYaw = cfg.defaultYaw;
      r.targetFpPitch = -0.03;
      r.lastReportedRoom = cfg.name;
      callbacksRef.current.onRoomChange?.(cfg.name);
    }
  }, [viewMode]);

  // Reactive telemetry state update
  useEffect(() => {
    const r = threeRefs.current;
    if (!r.scene) return;

    const reported = twinData?.reported || {};

    Object.keys(ROOM_CONFIG).forEach((key) => {
      const cfg = ROOM_CONFIG[key];
      const isOn = reported[cfg.lightKey] === 1;

      if (r.roomPointLights[key]) {
        r.roomPointLights[key].intensity = isOn ? 4.2 : 0;
        r.roomPointLights[key].distance = 18;
        r.roomPointLights[key].decay = 1.15;
      }
      if (r.roomFillLights[key]) {
        r.roomFillLights[key].intensity = isOn ? 2.1 : 0;
        r.roomFillLights[key].distance = 16;
        r.roomFillLights[key].decay = 1.2;
      }
      if (r.roomAccentLights[key]) {
        r.roomAccentLights[key].forEach((acc) => {
          if (acc.mesh?.material) {
            acc.mesh.material.emissiveIntensity = isOn ? acc.onIntensity : acc.offIntensity;
          }
        });
      }
      if (r.roomBulbMeshes[key]) {
        r.roomBulbMeshes[key].material.color.setHex(isOn ? 0xfef08a : 0x475569);
        r.roomBulbMeshes[key].material.emissive.setHex(isOn ? 0xf59e0b : 0x000000);
        r.roomBulbMeshes[key].material.emissiveIntensity = isOn ? 3.2 : 0;
      }
      if (r.wallSwitchLevers[key]) {
        r.wallSwitchLevers[key].rotation.x = isOn ? -0.32 : 0.32;
      }
      if (r.wallSwitchLeds[key]) {
        const isMismatch = twinData?.mismatch?.detected && twinData?.mismatch?.zone === cfg.lightKey;
        if (isMismatch) {
          r.wallSwitchLeds[key].material.color.setHex(0xef4444);
          r.wallSwitchLeds[key].material.emissive.setHex(0xdc2626);
          r.wallSwitchLeds[key].material.emissiveIntensity = 2.5;
        } else {
          r.wallSwitchLeds[key].material.color.setHex(isOn ? 0x22c55e : 0x38bdf8);
          r.wallSwitchLeds[key].material.emissive.setHex(isOn ? 0x16a34a : 0x0284c7);
          r.wallSwitchLeds[key].material.emissiveIntensity = isOn ? 2.2 : 0.65;
        }
      }

      const hsDot = document.getElementById(`hs-dot-${key}`);
      const hsState = document.getElementById(`hs-state-${key}`);

      if (hsDot) {
        hsDot.className = isOn
          ? 'w-2 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_#fbbf24]'
          : 'w-2 h-2 rounded-full bg-slate-500';
      }
      if (hsState) {
        hsState.textContent = isOn ? 'ON' : 'OFF';
        hsState.className = isOn
          ? 'text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 transition'
          : 'text-[10px] font-bold px-1.5 py-0.5 rounded bg-slate-700 text-slate-300 transition';
      }
    });

    // Cập nhật đèn LED & độ nhấn của 4 nút trên Bảng điều khiển Quạt 3D tại Bếp
    const activeFanSpeed =
      reported.fan_speed !== undefined ? reported.fan_speed : reported.fan_kitchen ? 3 : 0;
    [0, 1, 2, 3].forEach((lvl) => {
      const led = r.fanButtonLeds[lvl];
      const cap = r.fanButtonCaps[lvl];
      const isActive = activeFanSpeed === lvl;
      if (led) {
        const activeHex = lvl === 0 ? 0xf59e0b : 0x38bdf8;
        led.material.color.setHex(isActive ? activeHex : 0x475569);
        led.material.emissive.setHex(isActive ? activeHex : 0x000000);
        led.material.emissiveIntensity = isActive ? 2.4 : 0;
      }
      if (cap) {
        cap.position.z = isActive ? 0.018 : 0.028;
      }
    });

    // Cập nhật màn hình Nhiệt kế 3D trên tường
    if (r.thermoCanvas && r.thermoTex) {
      const ctx = r.thermoCanvas.getContext('2d');
      const tempVal = Number(reported.temperature ?? 27.8).toFixed(1);
      const humVal = Number(reported.humidity ?? 66).toFixed(0);
      const lightVal = Number(reported.light_level ?? 10);

      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 256, 160);
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.strokeRect(4, 4, 248, 152);

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 16px sans-serif';
      ctx.fillText('NHIET KE SMART HOME', 22, 30);

      ctx.fillStyle = Number(tempVal) >= 32 ? '#fb7185' : '#f8fafc';
      ctx.font = 'bold 46px monospace';
      ctx.fillText(`${tempVal}°C`, 22, 86);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(`DO AM: ${humVal}%`, 22, 122);
      ctx.fillStyle = '#facc15';
      ctx.fillText(`ANH SANG: ${lightVal}%`, 22, 146);

      r.thermoTex.needsUpdate = true;
    }
  }, [twinData]);

  // Xử lý Joystick ảo cho thiết bị cảm ứng (Mobile App Capacitor)
  const updateJoystick = (clientX, clientY) => {
    const maxR = 36;
    const dx = clientX - joyOriginRef.current.x;
    const dy = clientY - joyOriginRef.current.y;
    const dist = Math.hypot(dx, dy);
    const clampedDist = Math.min(maxR, dist);
    const angle = Math.atan2(dy, dx);
    const nx = dist > 0 ? (Math.cos(angle) * clampedDist) / maxR : 0;
    const ny = dist > 0 ? (Math.sin(angle) * clampedDist) / maxR : 0;

    setJoyOffset({ x: nx * maxR, y: ny * maxR });
    threeRefs.current.virtualMove = { x: nx, y: -ny };
  };

  const resetJoystick = () => {
    joyActiveRef.current = false;
    setJoyOffset({ x: 0, y: 0 });
    threeRefs.current.virtualMove = { x: 0, y: 0 };
  };

      return (
    <div
      className="absolute inset-0 w-full h-full overflow-hidden"
      style={{ touchAction: 'none', userSelect: 'none', WebkitUserSelect: 'none' }}
    >
      <div ref={containerRef} className="absolute inset-0 w-full h-full" />
      <div
        ref={hotspotsLayerRef}
        className="fixed inset-0 pointer-events-none z-10 overflow-hidden"
      />

      {/* Thông báo tương tác trực tiếp trên mô hình 3D */}
      {walkToast && (
        <div
          style={{
            position: 'absolute',
            top: '96px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 75,
            padding: '7px 16px',
            borderRadius: '14px',
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid rgba(56, 189, 248, 0.55)',
            color: '#e0f2fe',
            fontSize: '12px',
            fontWeight: 700,
            boxShadow: '0 8px 25px rgba(0,0,0,0.6)',
            pointerEvents: 'none'
          }}
        >
          {walkToast}
        </div>
      )}

      {/* Cụm Joystick / D-Pad ảo góc dưới bên trái khi ở mọi góc nhìn bên trong nhà */}
      {['walkthrough', 'walk', 'living', 'bedroom', 'kitchen', 'balcony'].includes(viewMode) && (
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            const rect = e.currentTarget.getBoundingClientRect();
            joyOriginRef.current = {
              x: rect.left + rect.width / 2,
              y: rect.top + rect.height / 2
            };
            joyActiveRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!joyActiveRef.current) return;
            e.stopPropagation();
            updateJoystick(e.clientX, e.clientY);
          }}
          onPointerUp={(e) => {
            e.stopPropagation();
            resetJoystick();
          }}
          onPointerCancel={(e) => {
            e.stopPropagation();
            resetJoystick();
          }}
          style={{
            position: 'absolute',
            bottom: isMobileViewport ? 'calc(215px + env(safe-area-inset-bottom, 0px))' : '88px',
            left: '16px',
            width: isMobileViewport ? '104px' : '112px',
            height: isMobileViewport ? '104px' : '112px',
            borderRadius: '50%',
            background: 'rgba(15, 23, 42, 0.55)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            border: '1.5px solid rgba(56, 189, 248, 0.45)',
            boxShadow: '0 10px 28px rgba(0,0,0,0.45)',
            zIndex: 55,
            touchAction: 'none',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            userSelect: 'none'
          }}
          title="Kéo để di chuyển trong căn hộ"
        >
          <span style={{ position: 'absolute', top: '6px', fontSize: '10px', color: '#7dd3fc', fontWeight: 800 }}>▲</span>
          <span style={{ position: 'absolute', bottom: '6px', fontSize: '10px', color: '#7dd3fc', fontWeight: 800 }}>▼</span>
          <span style={{ position: 'absolute', left: '8px', fontSize: '10px', color: '#7dd3fc', fontWeight: 800 }}>◀</span>
          <span style={{ position: 'absolute', right: '8px', fontSize: '10px', color: '#7dd3fc', fontWeight: 800 }}>▶</span>

          {/* Núm điều hướng Joystick */}
          <div
            style={{
              width: '42px',
              height: '42px',
              borderRadius: '50%',
              background: 'radial-gradient(circle at 35% 35%, #38bdf8, #0284c7)',
              border: '2px solid rgba(255,255,255,0.65)',
              boxShadow: '0 0 14px rgba(56, 189, 248, 0.65)',
              transform: `translate(${joyOffset.x}px, ${joyOffset.y}px)`,
              transition: joyActiveRef.current ? 'none' : 'transform 0.15s ease-out',
              pointerEvents: 'none'
            }}
          />
        </div>
      )}
    </div>
  );
}
