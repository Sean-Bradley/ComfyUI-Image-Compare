import { app } from "/scripts/app.js";

app.registerExtension({
    name: "SBCODE.ImageCompareNode",

    async beforeRegisterNodeDef(nodeType, nodeData) {
        if (nodeData.name !== "ImageCompareNode" && nodeType.comfyClass !== "ImageCompareNode") return;

        function fitContain(srcW, srcH, maxW, maxH) {
            if (!srcW || !srcH || !maxW || !maxH) {
                return { x: 0, y: 0, w: 0, h: 0 };
            }
            const scale = Math.min(maxW / srcW, maxH / srcH);
            const w = Math.max(1, Math.floor(srcW * scale));
            const h = Math.max(1, Math.floor(srcH * scale));
            return {
                x: Math.floor((maxW - w) / 2),
                y: Math.floor((maxH - h) / 2),
                w,
                h,
            };
        }

        function drawComparison(ctx, node, drawX, drawY, drawW, drawH) {
            ctx.save();
            ctx.fillStyle = "#111";
            ctx.fillRect(drawX, drawY, drawW, drawH);

            const hasImageA = node.imgA?.complete && node.imgA.naturalWidth > 0;
            const hasImageB = node.imgB?.complete && node.imgB.naturalWidth > 0;
            const rectA = hasImageA
                ? fitContain(node.imgA.width, node.imgA.height, drawW, drawH)
                : { x: 0, y: 0, w: drawW, h: drawH };
            const rectB = hasImageB
                ? fitContain(node.imgB.width, node.imgB.height, drawW, drawH)
                : { x: 0, y: 0, w: drawW, h: drawH };

            if (hasImageB) {
                ctx.drawImage(node.imgB, drawX + rectB.x, drawY + rectB.y, rectB.w, rectB.h);
            }

            if (hasImageA) {
                const splitX = drawX + Math.floor(drawW * node.sliderPos);
                ctx.save();
                ctx.beginPath();
                ctx.rect(drawX, drawY, splitX - drawX, drawH);
                ctx.clip();
                ctx.drawImage(node.imgA, drawX + rectA.x, drawY + rectA.y, rectA.w, rectA.h);
                ctx.restore();

                ctx.strokeStyle = "#00e0ff";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.moveTo(splitX, drawY);
                ctx.lineTo(splitX, drawY + drawH);
                ctx.stroke();

                if (node.hovered || node.dragging) {
                    ctx.fillStyle = "#00e0ff";
                    ctx.beginPath();
                    ctx.arc(splitX, drawY + drawH / 2, 5, 0, Math.PI * 2);
                    ctx.fill();
                }
            }

            ctx.fillStyle = "white";
            ctx.font = "bold 14px sans-serif";
            ctx.shadowColor = "black";
            ctx.shadowOffsetX = 2;
            ctx.shadowOffsetY = 2;
            ctx.fillText("A", drawX + 8, drawY + 20);
            ctx.fillText("B", drawX + drawW - 20, drawY + 20);

            if (hasImageA && hasImageB) {
                ctx.font = "normal 10px sans-serif";
                ctx.fillText(`${node.imgA.width}x${node.imgA.height}`, drawX + 8, drawY + 34);
                ctx.textAlign = "right";
                ctx.fillText(`${node.imgB.width}x${node.imgB.height}`, drawX + drawW - 10, drawY + 34);
            }
            ctx.restore();
        }

        const origOnNodeCreated = nodeType.prototype.onNodeCreated;
        nodeType.prototype.onNodeCreated = function () {
            if (origOnNodeCreated) origOnNodeCreated.apply(this, arguments);

            if (!this.size || this.size[0] < 100 || this.size[1] < 100) {
                this.size = [532, 582];
            }

            this.sliderPos = 0.5;
            this.dragging = false;
            this.hovered = false;

            const getDrawGeom = () => {
                const margin = 10;
                const topOffset = 40;
                return {
                    drawX: margin,
                    drawY: margin + topOffset,
                    drawW: this.size[0] - margin * 2,
                    drawH: this.size[1] - margin * 2 - topOffset,
                };
            };

            const drawDomPreview = () => {
                const canvas = this.compareCanvas;
                if (!canvas) return;
                const width = canvas.clientWidth;
                const height = canvas.clientHeight;
                if (!width || !height) return;

                const pixelRatio = window.devicePixelRatio || 1;
                const pixelWidth = Math.round(width * pixelRatio);
                const pixelHeight = Math.round(height * pixelRatio);
                if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
                    canvas.width = pixelWidth;
                    canvas.height = pixelHeight;
                }

                const ctx = canvas.getContext("2d");
                if (!ctx) return;
                ctx.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
                drawComparison(ctx, this, 0, 0, width, height);
            };

            const updateDomSlider = (event) => {
                const bounds = this.compareCanvas.getBoundingClientRect();
                if (!bounds.width) return;
                this.sliderPos = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
                drawDomPreview();
                this.setDirtyCanvas?.(true, true);
            };

            if (typeof this.addDOMWidget === "function") {
                const resizeHandleClearance = 16;
                const container = document.createElement("div");
                container.style.position = "relative";
                container.style.display = "block";
                container.style.width = "100%";
                container.style.height = "100%";
                container.style.minWidth = "0";
                container.style.minHeight = "0";
                container.style.overflow = "hidden";

                const canvas = document.createElement("canvas");
                canvas.className = "image-compare-preview";
                canvas.style.position = "absolute";
                canvas.style.inset = "0";
                canvas.style.width = "100%";
                canvas.style.height = "100%";
                canvas.style.touchAction = "none";
                container.appendChild(canvas);
                this.compareCanvas = canvas;
                this.addDOMWidget("Image Compare", "compare", container, {
                    getHeight: () => 460,
                    getMinHeight: () => 160,
                    hideOnZoom: false,
                    margin: resizeHandleClearance,
                    vueNodeRenderer: "dom",
                });

                canvas.addEventListener("pointerdown", (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    this.dragging = true;
                    canvas.setPointerCapture(event.pointerId);
                    updateDomSlider(event);
                });
                canvas.addEventListener("pointermove", (event) => {
                    const bounds = canvas.getBoundingClientRect();
                    const splitX = bounds.left + bounds.width * this.sliderPos;
                    const handleY = bounds.top + bounds.height / 2;
                    this.hovered = Math.hypot(event.clientX - splitX, event.clientY - handleY) < 15;
                    if (this.dragging) updateDomSlider(event);
                    else drawDomPreview();
                });
                const finishDrag = (event) => {
                    this.dragging = false;
                    if (canvas.hasPointerCapture(event.pointerId)) {
                        canvas.releasePointerCapture(event.pointerId);
                    }
                    drawDomPreview();
                };
                canvas.addEventListener("pointerup", finishDrag);
                canvas.addEventListener("pointercancel", finishDrag);
                canvas.addEventListener("pointerleave", () => {
                    if (!this.dragging) {
                        this.hovered = false;
                        drawDomPreview();
                    }
                });

                if (typeof ResizeObserver !== "undefined") {
                    this.compareResizeObserver = new ResizeObserver(drawDomPreview);
                    this.compareResizeObserver.observe(canvas);
                }

                const origOnRemoved = this.onRemoved;
                this.onRemoved = function () {
                    this.compareResizeObserver?.disconnect();
                    if (origOnRemoved) origOnRemoved.apply(this, arguments);
                };
            }

            this.onMouseDown = function (_, pos) {
                const { drawX, drawY, drawW, drawH } = getDrawGeom();
                const x = pos[0] - drawX;
                const y = pos[1] - drawY;
                if (x < 0 || x > drawW || y < 0 || y > drawH) return false;

                this.dragging = true;
                this.sliderPos = Math.max(0, Math.min(1, x / drawW));
                this.setDirtyCanvas?.(true, true);
                return true;
            };

            this.onMouseMove = function (event, pos) {
                const { drawX, drawY, drawW, drawH } = getDrawGeom();
                const splitX = drawX + Math.floor(drawW * this.sliderPos);
                const handleY = drawY + Math.floor(drawH / 2);
                this.hovered = Math.hypot(pos[0] - splitX, pos[1] - handleY) < 15;

                if (this.dragging && event?.buttons === 0) this.dragging = false;
                if (this.dragging) {
                    const x = Math.max(0, Math.min(drawW, pos[0] - drawX));
                    this.sliderPos = x / drawW;
                }
                this.setDirtyCanvas?.(true, true);
            };

            this.onDrawForeground = function (ctx) {
                if (this.compareCanvas) return;
                const { drawX, drawY, drawW, drawH } = getDrawGeom();
                drawComparison(ctx, this, drawX, drawY, drawW, drawH);
            };

            const origOnExecuted = this.onExecuted;
            this.onExecuted = function (output) {
                if (origOnExecuted) origOnExecuted.apply(this, arguments);

                if (output?.b64_a && output?.b64_b) {
                    if (this.imgA) this.imgA.src = "";
                    if (this.imgB) this.imgB.src = "";

                    this.imgA = new Image();
                    this.imgB = new Image();
                    this.imgA.onerror = () => console.warn("[SBCODE.ImageCompareNode] Failed to load image A");
                    this.imgB.onerror = () => console.warn("[SBCODE.ImageCompareNode] Failed to load image B");
                    const redraw = () => {
                        drawDomPreview();
                        this.setDirtyCanvas?.(true, true);
                    };
                    this.imgA.onload = redraw;
                    this.imgB.onload = redraw;

                    const imageA = Array.isArray(output.b64_a) ? output.b64_a.join("") : output.b64_a;
                    const imageB = Array.isArray(output.b64_b) ? output.b64_b.join("") : output.b64_b;
                    this.imgA.src = `data:image/png;base64,${imageA}`;
                    this.imgB.src = `data:image/png;base64,${imageB}`;
                } else {
                    console.warn("[SBCODE.ImageCompareNode] Missing image base64 data.");
                }
            };
        };
    },
});
