(function (global) {
        // Export all palette rows together into a single Infinite Painter .clrs file
        function exportInfinitePainterClrs() {
            const paletteName = getPaletteName();
            const payload = JSON.stringify(PaletteExports.createInfinitePainterPayload({
                paletteName,
                palettes: appState.palettes,
                generatePalette,
                colorToHex: oklch_to_hex
            }), null, 2);

            // Use application/octet-stream so Android Download Manager preserves the .clrs extension instead of appending .json
            const bytes = new TextEncoder().encode(payload);
            const blob = new Blob([bytes], { type: PaletteExports.EXPORT_MIME_TYPES.infinitePainter });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${getSafePaletteFileBase()}.clrs`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast('Infinite Painter palette download started.', 'success');
        }

        function openAseExportDialog() {
            const modal = document.getElementById('ase-export-modal');
            const typeSelect = document.getElementById('ase-swatch-type-select');
            if (!modal || !typeSelect) return;
            refreshAseExportPreview();
            openDialog(modal, typeSelect);
        }

        function closeAseExportDialog() {
            closeDialog(document.getElementById('ase-export-modal'));
        }

        function refreshAseExportPreview() {
            const typeSelect = document.getElementById('ase-swatch-type-select');
            const previewEl = document.getElementById('ase-export-preview');
            const countEl = document.getElementById('ase-export-count');
            if (!typeSelect || !previewEl || !countEl) return;

            const prefix = getPaletteName();
            const selectedType = typeSelect.options[typeSelect.selectedIndex].textContent;
            let totalSwatches = 0;
            const fragment = document.createDocumentFragment();

            appState.palettes.forEach((cfg, rowIndex) => {
                const palette = generatePalette(cfg);
                const paletteName = getPaletteDisplayName(cfg, rowIndex);
                const groupName = `${prefix} - ${paletteName}`;
                const numberWidth = Math.max(2, String(palette.length).length);
                const group = document.createElement('section');
                group.className = 'p-3 rounded-xl bg-slate-950/70 border border-slate-800';
                group.title = groupName;

                const heading = document.createElement('h5');
                heading.className = 'mb-2 text-xs font-semibold text-slate-200 truncate';
                heading.textContent = groupName;
                heading.title = groupName;
                group.appendChild(heading);

                const swatches = document.createElement('div');
                swatches.className = 'flex flex-wrap gap-1.5';
                palette.forEach((color, i) => {
                    const swatchName = `${prefix} - ${paletteName} - ${String(i + 1).padStart(numberWidth, '0')}`;
                    const hex = oklch_to_hex(color.l, color.c, color.h).toUpperCase();
                    const swatch = document.createElement('div');
                    swatch.className = 'h-5 w-5 shrink-0 rounded border border-white/10 cursor-help';
                    swatch.title = `${groupName} / ${swatchName} — ${hex}`;
                    swatch.setAttribute('role', 'img');
                    swatch.setAttribute('aria-label', `${groupName}, ${swatchName}, ${hex}`);
                    swatch.style.backgroundColor = hex;
                    swatches.appendChild(swatch);
                });
                group.appendChild(swatches);
                fragment.appendChild(group);
                totalSwatches += palette.length;
            });

            previewEl.replaceChildren(fragment);
            countEl.textContent = `${appState.palettes.length} groups · ${totalSwatches} swatches · ${selectedType}`;
        }

        function buildAseExportBytes(rawSwatchType) {
            return PaletteExports.buildAseExportBytes({
                paletteName: getPaletteName(),
                palettes: appState.palettes,
                generatePalette,
                colorToHex: oklch_to_hex,
                getDisplayName: getPaletteDisplayName,
                swatchType: rawSwatchType
            });
        }

        function downloadAseExport() {
            const typeSelect = document.getElementById('ase-swatch-type-select');
            const bytes = buildAseExportBytes(typeSelect.value);
            const blob = new Blob([bytes], { type: PaletteExports.EXPORT_MIME_TYPES.ase });
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url;
            link.download = `${getSafePaletteFileBase()}.ase`;
            document.body.appendChild(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            closeAseExportDialog();
            showToast('Adobe Swatch Exchange download started.', 'success');
        }

        function buildPaletteSwatchCardsCanvas() {
            const paletteRows = appState.palettes.map(cfg => generatePalette(cfg));
            const drawPlan = PaletteExports.createSwatchCardDrawPlan(paletteRows, oklch_to_hex);
            const canvas = document.createElement('canvas');
            canvas.width = drawPlan.width;
            canvas.height = drawPlan.height;

            const context = canvas.getContext('2d');
            if (!context) {
                showToast('Unable to create the PNG swatch cards.');
                return null;
            }

            drawPlan.swatches.forEach(swatch => {
                context.fillStyle = swatch.hex;
                context.fillRect(swatch.x, swatch.y, swatch.width, swatch.height);
            });
            return canvas;
        }

        function exportPaletteSwatchCardsPng() {
            const canvas = buildPaletteSwatchCardsCanvas();
            if (!canvas) return;
            canvas.toBlob(blob => {
                if (!blob) {
                    showToast('Failed to generate the PNG swatch cards.');
                    return;
                }
                const url = URL.createObjectURL(blob);
                const link = document.createElement('a');
                link.href = url;
                link.download = `${getSafePaletteFileBase()}.png`;
                document.body.appendChild(link);
                link.click();
                link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                showToast('PNG swatch card download started.', 'success');
            }, PaletteExports.EXPORT_MIME_TYPES.png);
        }

        // CSS Custom Properties (oklch() and hex) Export Helpers & Dialog
        let cssExportFormat = 'oklch'; // 'oklch' | 'hex' | 'both'

        function setCssExportFormat(format) {
            cssExportFormat = format;
            refreshCssExportPreview();
        }

        function formatCssOklch(p) {
            return PaletteExports.formatCssOklch(p, appState.huePreservingGamut, resolveSrgbGamutColor);
        }

        function buildCssVariablesOutput(format = cssExportFormat) {
            return PaletteExports.buildCssVariablesOutput({
                format,
                paletteName: getPaletteName(),
                palettes: appState.palettes,
                generatePalette,
                colorToHex: oklch_to_hex,
                formatOklch: formatCssOklch,
                getDisplayName: getPaletteDisplayName
            });
        }

        function refreshCssExportPreview() {
            const previewEl = document.getElementById('css-export-preview');
            const countEl = document.getElementById('css-export-count');
            if (!previewEl) return;

            document.querySelectorAll('.css-format-option').forEach(btn => {
                const isActive = btn.dataset.cssFormat === cssExportFormat;
                btn.className = isActive
                    ? 'css-format-option py-1.5 px-2 rounded-md text-xs font-semibold transition-colors bg-blue-600 text-white'
                    : 'css-format-option py-1.5 px-2 rounded-md text-xs font-semibold transition-colors text-slate-400 hover:text-white';
                btn.setAttribute('aria-pressed', String(isActive));
            });

            const { cssText, totalVars } = buildCssVariablesOutput(cssExportFormat);
            previewEl.value = cssText;
            if (countEl) {
                countEl.textContent = `${totalVars} variable${totalVars === 1 ? '' : 's'}`;
            }
        }

        function openCssExportDialog(defaultFormat = null) {
            const modal = document.getElementById('css-export-modal');
            const copyLabel = document.getElementById('css-export-copy-label');
            if (!modal) return;
            if (defaultFormat) cssExportFormat = defaultFormat;
            if (copyLabel) copyLabel.textContent = 'Copy CSS';
            refreshCssExportPreview();
            const previewEl = document.getElementById('css-export-preview');
            openDialog(modal, previewEl);
        }

        function closeCssExportDialog() {
            closeDialog(document.getElementById('css-export-modal'));
        }

        async function copyCssExportToClipboard() {
            const previewEl = document.getElementById('css-export-preview');
            const copyLabel = document.getElementById('css-export-copy-label');
            if (!previewEl) return;

            if (!await writeTextToClipboard(previewEl.value)) {
                showToast('Unable to copy CSS custom properties to the clipboard.');
                return;
            }
            if (copyLabel) {
                copyLabel.textContent = 'Copied!';
                setTimeout(() => {
                    copyLabel.textContent = 'Copy CSS';
                }, 1500);
            }
            showToast('CSS custom properties copied to clipboard.', 'success');
        }

        function downloadCssExportFile() {
            const { cssText, prefix } = buildCssVariablesOutput(cssExportFormat);
            const suffix = cssExportFormat === 'both' ? 'variables' : cssExportFormat;
            const blob = new Blob([cssText], { type: PaletteExports.EXPORT_MIME_TYPES.css });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${prefix}-${suffix}.css`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            showToast('CSS file download started.', 'success');
        }

        // Sanitize and export/import full generator configuration (excluding undo memory)
        function exportConfigurationJson() {
            const data = AppState.createSessionData(appState);
            const payload = JSON.stringify(data, null, 2);
            const blob = new Blob([payload], { type: PaletteExports.EXPORT_MIME_TYPES.configuration });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${getSafePaletteFileBase()}.json`;
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
            showToast('Configuration JSON download started.', 'success');
        }

        function importConfigurationJson(file) {
            if (!file) return;
            if (file.size > AppState.MAX_CONFIGURATION_BYTES) {
                showToast(`Import file exceeds the ${Math.floor(AppState.MAX_CONFIGURATION_BYTES / 1024)} KB limit.`);
                return;
            }
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    if (typeof reader.result !== 'string') {
                        throw new Error('The selected file could not be read as text.');
                    }
                    const parsed = JSON.parse(reader.result);
                    const imported = AppState.parseConfiguration(parsed);
                    const paletteCount = imported.palettes.length;
                    const paletteLabel = paletteCount === 1 ? 'palette' : 'palettes';
                    if (!window.confirm(`Import ${paletteCount} ${paletteLabel} and replace the current palette setup?`)) {
                        return;
                    }
                    recordImmediateUndo();
                    appState.palettes = imported.palettes;
                    appState.activeIndex = imported.activeIndex;
                    appState.paletteName = imported.paletteName;
                    if (imported.tonalScale !== null) appState.tonalScale = imported.tonalScale;
                    if (imported.huePreservingGamut !== null) appState.huePreservingGamut = imported.huePreservingGamut;
                    appState.syncPaletteSteps = imported.syncPaletteSteps;
                    state = appState.palettes[appState.activeIndex];
                    synchronizePaletteStepsToActive();
                    updateAll();
                    showToast('Configuration imported.', 'success');
                } catch (err) {
                    const message = err && typeof err.message === 'string' ? err.message : 'Unknown error.';
                    showToast(`Failed to import JSON configuration: ${message}`);
                }
            };
            reader.onerror = () => showToast('Failed to read the selected JSON configuration file.');
            reader.onabort = () => showToast('Reading the JSON configuration file was cancelled.');
            reader.readAsText(file);
        }

    global.PaletteExportUI = {
        exportInfinitePainterClrs, openAseExportDialog, closeAseExportDialog, refreshAseExportPreview,
        downloadAseExport, exportPaletteSwatchCardsPng, openCssExportDialog, closeCssExportDialog,
        copyCssExportToClipboard, downloadCssExportFile, exportConfigurationJson, importConfigurationJson,
        setCssExportFormat
    };
})(globalThis);
