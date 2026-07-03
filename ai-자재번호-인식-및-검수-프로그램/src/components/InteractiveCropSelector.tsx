import React, { useRef, useState, useEffect } from "react";
import { Crop, Sparkles, Check, X } from "lucide-react";

interface InteractiveCropSelectorProps {
  imageSrc: string;
  initialBox?: [number, number, number, number];
  onCropChange?: (box: [number, number, number, number]) => void;
  onConfirmCrop: (croppedBase64: string, box: [number, number, number, number]) => void;
  onCancel: () => void;
}

export default function InteractiveCropSelector({
  imageSrc,
  initialBox = [0, 0, 1000, 1000],
  onCropChange,
  onConfirmCrop,
  onCancel,
}: InteractiveCropSelectorProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number } | null>(null);
  const [currentBox, setCurrentBox] = useState<[number, number, number, number]>(initialBox);
  const [croppedBase64, setCroppedBase64] = useState<string | null>(null);

  // Initialize with initialBox if provided
  useEffect(() => {
    setCurrentBox(initialBox);
    setCroppedBase64(null);
  }, [initialBox, imageSrc]);

  // Convert client coordinate to relative coordinate (0..1000)
  const getRelativeCoords = (clientX: number, clientY: number) => {
    const img = imgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();

    // Calculate relative coordinate (0 to 1000) clamped to image boundary
    const x = Math.max(0, Math.min(1000, ((clientX - rect.left) / rect.width) * 1000));
    const y = Math.max(0, Math.min(1000, ((clientY - rect.top) / rect.height) * 1000));

    return { x, y };
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    const coords = getRelativeCoords(e.clientX, e.clientY);
    if (!coords) return;

    setIsDragging(true);
    setDragStart(coords);
    setCurrentBox([coords.y, coords.x, coords.y, coords.x]);
    setCroppedBase64(null);
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging || !dragStart) return;
    const coords = getRelativeCoords(e.clientX, e.clientY);
    if (!coords) return;

    const ymin = Math.min(dragStart.y, coords.y);
    const xmin = Math.min(dragStart.x, coords.x);
    const ymax = Math.max(dragStart.y, coords.y);
    const xmax = Math.max(dragStart.x, coords.x);

    const newBox: [number, number, number, number] = [ymin, xmin, ymax, xmax];
    setCurrentBox(newBox);
    if (onCropChange) {
      onCropChange(newBox);
    }
  };

  const handleMouseUp = () => {
    if (!isDragging) return;
    setIsDragging(false);

    const [ymin, xmin, ymax, xmax] = currentBox;
    // Check if drawn box has a minimum size
    if (xmax - xmin < 10 || ymax - ymin < 10) {
      // Too small, reset or ignore
      return;
    }

    generateCroppedBase64(currentBox);
  };

  // Touch support for mobile/tablets
  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const coords = getRelativeCoords(touch.clientX, touch.clientY);
    if (!coords) return;

    setIsDragging(true);
    setDragStart(coords);
    setCurrentBox([coords.y, coords.x, coords.y, coords.x]);
    setCroppedBase64(null);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging || !dragStart || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const coords = getRelativeCoords(touch.clientX, touch.clientY);
    if (!coords) return;

    const ymin = Math.min(dragStart.y, coords.y);
    const xmin = Math.min(dragStart.x, coords.x);
    const ymax = Math.max(dragStart.y, coords.y);
    const xmax = Math.max(dragStart.x, coords.x);

    const newBox: [number, number, number, number] = [ymin, xmin, ymax, xmax];
    setCurrentBox(newBox);
    if (onCropChange) {
      onCropChange(newBox);
    }
  };

  const handleTouchEnd = () => {
    handleMouseUp();
  };

  // Generate base64 of cropped area using off-screen canvas
  const generateCroppedBase64 = (box: [number, number, number, number]) => {
    const img = imgRef.current;
    if (!img) return;

    const [ymin, xmin, ymax, xmax] = box;

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const imgWidth = img.naturalWidth || img.width;
    const imgHeight = img.naturalHeight || img.height;

    const cropX = (xmin / 1000) * imgWidth;
    const cropY = (ymin / 1000) * imgHeight;
    const cropW = ((xmax - xmin) / 1000) * imgWidth;
    const cropH = ((ymax - ymin) / 1000) * imgHeight;

    canvas.width = cropW;
    canvas.height = cropH;

    try {
      ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
      const base64 = canvas.toDataURL("image/png");
      setCroppedBase64(base64);
    } catch (err) {
      console.error("Failed to crop image canvas:", err);
    }
  };

  // Format box sizes for user display
  const boxWidthPercent = Math.round((currentBox[3] - currentBox[1]) / 10);
  const boxHeightPercent = Math.round((currentBox[2] - currentBox[0]) / 10);

  return (
    <div className="flex flex-col gap-3.5 bg-gray-50 border border-gray-200 rounded-xl p-4 shadow-inner">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold text-amber-600 bg-amber-50 border border-amber-200 px-2.5 py-0.5 rounded-full flex items-center gap-1 animate-pulse">
            <Crop className="w-3 h-3" />
            수동 영역 크롭 모드 활성화됨
          </span>
          <button
            onClick={onCancel}
            className="text-gray-400 hover:text-gray-600 p-1 rounded-lg transition-colors cursor-pointer"
            title="수동 지정 취소"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-[11px] text-gray-500 leading-normal">
          마우스로 사진 위를 <strong>클릭 & 드래그</strong>하여 자재번호가 포함된 영역을 사각형으로 그려주세요.
        </p>
      </div>

      <div 
        ref={containerRef}
        className="relative w-full max-h-[340px] flex items-center justify-center bg-gray-950 rounded-lg overflow-hidden select-none border border-gray-300"
      >
        <div className="relative">
          <img
            ref={imgRef}
            src={imageSrc}
            alt="Cropping source"
            onLoad={() => {
              if (initialBox && (initialBox[3] - initialBox[1] > 10) && (initialBox[2] - initialBox[0] > 10)) {
                generateCroppedBase64(initialBox);
              }
            }}
            className="max-w-full max-h-[320px] h-auto block pointer-events-none"
            crossOrigin="anonymous"
          />

          {/* Interaction overlay */}
          <div
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUp}
            onMouseLeave={handleMouseUp}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            className="absolute inset-0 cursor-crosshair z-10"
          />

          {/* Current Crop Box Drawing */}
          {currentBox && (currentBox[3] - currentBox[1] > 0) && (
            <div
              style={{
                position: "absolute",
                top: `${currentBox[0] / 10}%`,
                left: `${currentBox[1] / 10}%`,
                width: `${(currentBox[3] - currentBox[1]) / 10}%`,
                height: `${(currentBox[2] - currentBox[0]) / 10}%`,
              }}
              className="border-2 border-dashed border-amber-500 bg-amber-500/10 shadow-[0_0_12px_rgba(245,158,11,0.5)] pointer-events-none z-20"
            >
              {/* Dimensions label */}
              <span className="absolute bottom-full left-0 bg-amber-600 text-[9px] font-bold text-white px-1.5 py-0.5 rounded-t font-mono whitespace-nowrap">
                영역: {boxWidthPercent}% x {boxHeightPercent}%
              </span>
              
              {/* Corner styling guides */}
              <span className="absolute -top-1 -left-1 w-2.5 h-2.5 border-t-2 border-l-2 border-amber-500"></span>
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 border-t-2 border-r-2 border-amber-500"></span>
              <span className="absolute -bottom-1 -left-1 w-2.5 h-2.5 border-b-2 border-l-2 border-amber-500"></span>
              <span className="absolute -bottom-1 -right-1 w-2.5 h-2.5 border-b-2 border-r-2 border-amber-500"></span>
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Actions Bar */}
      <div className="flex gap-2.5">
        <button
          onClick={onCancel}
          className="flex-1 py-2 px-3 bg-white hover:bg-gray-50 border border-gray-200 text-gray-700 font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
          취소
        </button>

        <button
          onClick={() => {
            if (croppedBase64) {
              onConfirmCrop(croppedBase64, currentBox);
            }
          }}
          disabled={!croppedBase64}
          className="flex-1 py-2 px-3 bg-amber-600 hover:bg-amber-700 disabled:bg-gray-200 disabled:text-gray-400 disabled:border-gray-200 disabled:cursor-not-allowed text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-sm shadow-amber-100"
        >
          <Sparkles className="w-3.5 h-3.5" />
          AI 영역 지정 인식
        </button>
      </div>
    </div>
  );
}
