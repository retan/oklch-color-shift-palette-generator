(function (global) {
        /* --- 4. Three.js 3D Visualization --- */
        let scene, camera, renderer, controls, curveObject, sharedSphereGeo;
        let threeRenderRaf = null;
        const activeSpherePool = [];
        const tmpThreeColor = new THREE.Color();

        function schedule3DRender() {
            if (!renderer || threeRenderRaf !== null) return;
            threeRenderRaf = requestAnimationFrame(render3DFrame);
        }

        function render3DFrame() {
            threeRenderRaf = null;
            if (!renderer || !scene || !camera || !controls) return;
            controls.update();
            renderer.render(scene, camera);
        }

        function init3D() {
            const container = document.getElementById('3d-container');

            scene = new THREE.Scene();
            camera = new THREE.PerspectiveCamera(50, container.clientWidth / container.clientHeight, 0.1, 100);
            camera.position.set(12, 12, 18);

            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
            renderer.setSize(container.clientWidth, container.clientHeight);
            renderer.setClearColor(0x000000, 0); // Transparent background
            container.appendChild(renderer.domElement);

            controls = new THREE.OrbitControls(camera, renderer.domElement);
            controls.target.set(0, 5, 0);
            controls.enableDamping = true;
            controls.dampingFactor = 0.05;
            controls.addEventListener('change', schedule3DRender);
            controls.addEventListener('start', schedule3DRender);
            controls.addEventListener('end', schedule3DRender);
            renderer.domElement.addEventListener('pointerdown', schedule3DRender, { passive: true });
            renderer.domElement.addEventListener('pointermove', event => {
                if (event.buttons !== 0) schedule3DRender();
            }, { passive: true });
            renderer.domElement.addEventListener('wheel', schedule3DRender, { passive: true });

            sharedSphereGeo = new THREE.SphereGeometry(0.35, 16, 16);

            // Draw bounding cylinder (Visual representation of OKlch space)
            // L is Y-axis (0 to 1 -> scaled 0 to 10). Radius is C (max 0.4 -> scaled to 4)
            const cylGeo = new THREE.CylinderGeometry(4, 4, 10, 32, 1, true);
            const cylMat = new THREE.MeshBasicMaterial({ color: 0x334155, wireframe: true, transparent: true, opacity: 0.15 });
            const cylinder = new THREE.Mesh(cylGeo, cylMat);
            cylinder.position.y = 5;
            scene.add(cylinder);

            // Draw central L axis
            const axisGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0,0,0), new THREE.Vector3(0,10,0)]);
            scene.add(new THREE.Line(axisGeo, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.2 })));

            // Draw Chroma limit rings
            const ringMat = new THREE.LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.3 });
            [0, 5, 10].forEach(y => {
                let pts = [];
                for(let i=0; i<=64; i++) {
                    let a = (i/64)*Math.PI*2;
                    pts.push(new THREE.Vector3(4*Math.cos(a), y, 4*Math.sin(a)));
                }
                scene.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), ringMat));
            });

            // Initialize the dynamic curve
            curveObject = new THREE.Line(
                new THREE.BufferGeometry(),
                new THREE.LineBasicMaterial({ vertexColors: true, linewidth: 3 })
            );
            scene.add(curveObject);

            scene.ghostGroup = new THREE.Group();
            scene.add(scene.ghostGroup);
            scene.stopSpheres = new THREE.Group();
            scene.add(scene.stopSpheres);

            // Allow clicking inactive (ghost) curves or spheres in 3D space to switch active palette
            const raycaster = new THREE.Raycaster();
            raycaster.params.Line.threshold = 0.35;
            const pointerNdc = new THREE.Vector2();
            let pointerDownPos = null;

            function getHitGhostPaletteIndex(clientX, clientY) {
                if (!scene || !scene.ghostGroup || scene.ghostGroup.children.length === 0) return -1;
                const rect = renderer.domElement.getBoundingClientRect();
                if (rect.width <= 0 || rect.height <= 0) return -1;
                pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
                pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
                raycaster.setFromCamera(pointerNdc, camera);
                const hits = raycaster.intersectObjects(scene.ghostGroup.children, false);
                for (let i = 0; i < hits.length; i++) {
                    const idx = hits[i].object && hits[i].object.userData ? hits[i].object.userData.paletteIndex : undefined;
                    if (typeof idx === 'number') return idx;
                }
                return -1;
            }

            renderer.domElement.addEventListener('pointerdown', (e) => {
                pointerDownPos = { x: e.clientX, y: e.clientY };
            });

            renderer.domElement.addEventListener('pointermove', (e) => {
                if (e.buttons !== 0) return;
                const hitIdx = getHitGhostPaletteIndex(e.clientX, e.clientY);
                container.style.cursor = hitIdx >= 0 ? 'pointer' : '';
            });

            renderer.domElement.addEventListener('pointerup', (e) => {
                if (!pointerDownPos) return;
                const distMoved = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
                pointerDownPos = null;
                if (distMoved < 6) {
                    const hitIdx = getHitGhostPaletteIndex(e.clientX, e.clientY);
                    if (hitIdx >= 0) {
                        selectPaletteRow(hitIdx);
                    }
                }
            });

            // Resize observer
            new ResizeObserver(() => {
                if (container.clientWidth > 0 && container.clientHeight > 0) {
                    camera.aspect = container.clientWidth / container.clientHeight;
                    camera.updateProjectionMatrix();
                    renderer.setSize(container.clientWidth, container.clientHeight);
                    schedule3DRender();
                }
            }).observe(container);

            schedule3DRender();
        }

        function update3D(palette, activeOnly = false, frameCache = null) {
            if (!curveObject) return;

            // Rebuild non-selected ghost palettes only when structure, selection, or global modes change
            const needsGhostRebuild = !activeOnly || (appState.palettes.length > 1 && scene.ghostGroup.children.length === 0);
            if (needsGhostRebuild) {
                while (scene.ghostGroup.children.length > 0) {
                    const child = scene.ghostGroup.children[0];
                    scene.ghostGroup.remove(child);
                    if (child.geometry && child.geometry !== sharedSphereGeo) child.geometry.dispose();
                    if (child.material) child.material.dispose();
                }

                appState.palettes.forEach((cfg, idx) => {
                    if (idx === appState.activeIndex) return;

                    const curves = getPaletteCurves(cfg, frameCache);
                    const gStartToMid = curves.startToMid.pts;
                    const gMidToEnd = curves.midToEnd.pts;
                    const gTotal = gStartToMid.length + gMidToEnd.length;

                    const gPos = new Float32Array(gTotal * 3);
                    const gCol = new Float32Array(gTotal * 3);
                    let offset = 0;
                    for (let seg = 0; seg < 2; seg++) {
                        const segPts = seg === 0 ? gStartToMid : gMidToEnd;
                        for (let i = 0; i < segPts.length; i++) {
                            const p = segPts[i];
                            const r = (p.c / MAX_C) * 4;
                            const a = p.h * Math.PI / 180;
                            gPos[offset] = r * Math.cos(a);
                            gPos[offset + 1] = p.l * 10;
                            gPos[offset + 2] = -r * Math.sin(a);

                            tmpThreeColor.set(getPreviewHex(p.l, p.c, p.h));
                            gCol[offset] = tmpThreeColor.r;
                            gCol[offset + 1] = tmpThreeColor.g;
                            gCol[offset + 2] = tmpThreeColor.b;
                            offset += 3;
                        }
                    }

                    const gCurveGeo = new THREE.BufferGeometry();
                    gCurveGeo.setAttribute('position', new THREE.BufferAttribute(gPos, 3));
                    gCurveGeo.setAttribute('color', new THREE.BufferAttribute(gCol, 3));
                    const gCurveMat = new THREE.LineBasicMaterial({
                        vertexColors: true,
                        linewidth: 3,
                        transparent: true,
                        opacity: 0.25,
                        depthWrite: false
                    });
                    const gCurveLine = new THREE.Line(gCurveGeo, gCurveMat);
                    gCurveLine.userData.paletteIndex = idx;
                    scene.ghostGroup.add(gCurveLine);

                    const gPalette = generatePalette(cfg, frameCache);
                    for (let i = 0; i < gPalette.length; i++) {
                        const p = gPalette[i];
                        const r = (p.c / MAX_C) * 4;
                        const a = p.h * Math.PI / 180;
                        const hex = getPreviewHex(p.l, p.c, p.h);
                        const mat = new THREE.MeshBasicMaterial({
                            color: hex,
                            transparent: true,
                            opacity: 0.25,
                            depthWrite: false
                        });
                        const mesh = new THREE.Mesh(sharedSphereGeo, mat);
                        mesh.position.set(r * Math.cos(a), p.l * 10, -r * Math.sin(a));
                        mesh.userData.paletteIndex = idx;
                        scene.ghostGroup.add(mesh);
                    }
                });
            }

            // Update active curve in-place using pre-allocated BufferAttributes
            const activeCurves = getPaletteCurves(state, frameCache);
            const startToMid = activeCurves.startToMid.pts;
            const midToEnd = activeCurves.midToEnd.pts;
            const vertCount = startToMid.length + midToEnd.length;

            let posAttr = curveObject.geometry.getAttribute('position');
            let colAttr = curveObject.geometry.getAttribute('color');
            if (!posAttr || posAttr.count !== vertCount) {
                posAttr = new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3);
                colAttr = new THREE.BufferAttribute(new Float32Array(vertCount * 3), 3);
                curveObject.geometry.setAttribute('position', posAttr);
                curveObject.geometry.setAttribute('color', colAttr);
            }

            const posArr = posAttr.array;
            const colArr = colAttr.array;
            let offset = 0;
            for (let seg = 0; seg < 2; seg++) {
                const segPts = seg === 0 ? startToMid : midToEnd;
                for (let i = 0; i < segPts.length; i++) {
                    const p = segPts[i];
                    const r = (p.c / MAX_C) * 4;
                    const a = p.h * Math.PI / 180;
                    posArr[offset] = r * Math.cos(a);
                    posArr[offset + 1] = p.l * 10;
                    posArr[offset + 2] = -r * Math.sin(a);

                    tmpThreeColor.set(getPreviewHex(p.l, p.c, p.h));
                    colArr[offset] = tmpThreeColor.r;
                    colArr[offset + 1] = tmpThreeColor.g;
                    colArr[offset + 2] = tmpThreeColor.b;
                    offset += 3;
                }
            }
            posAttr.needsUpdate = true;
            colAttr.needsUpdate = true;
            curveObject.geometry.computeBoundingSphere();

            // Reuse active stop sphere meshes & materials in-place
            const stopCount = palette ? palette.length : 0;
            while (activeSpherePool.length < stopCount) {
                const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
                const mesh = new THREE.Mesh(sharedSphereGeo, mat);
                scene.stopSpheres.add(mesh);
                activeSpherePool.push({ mesh, mat });
            }
            for (let i = 0; i < activeSpherePool.length; i++) {
                const entry = activeSpherePool[i];
                if (i < stopCount) {
                    const p = palette[i];
                    const r = (p.c / MAX_C) * 4;
                    const a = p.h * Math.PI / 180;
                    entry.mesh.visible = true;
                    entry.mesh.position.set(r * Math.cos(a), p.l * 10, -r * Math.sin(a));
                    entry.mat.color.set(getPreviewHex(p.l, p.c, p.h));
                } else {
                    entry.mesh.visible = false;
                }
            }
            schedule3DRender();
        }


    global.Palette3DView = {
        init3D, update3D
    };
})(globalThis);
