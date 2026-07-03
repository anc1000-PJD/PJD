import { useEffect, useRef, useState } from "react";

interface CroppedViewProps {
  imageSrc: string;
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] scaled 0 to 1000
  padding?: number;
  className?: string;
}

export default function CroppedView({
  imageSrc,
  box_2d = [0, 0, 1000, 1000],
  padding = 20,
  className = "",
}: CroppedViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!imageSrc) return;

    setLoading(true);
    setError(false);

    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = imageSrc;

    img.onload = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      const [ymin, xmin, ymax, xmax] = box_2d;

      // Calculate absolute pixel coordinates from relative 0..1000 range
      const imgWidth = img.naturalWidth || img.width;
      const imgHeight = img.naturalHeight || img.height;

      let pixelYmin = (ymin / 1000) * imgHeight;
      let pixelXmin = (xmin / 1000) * imgWidth;
      let pixelYmax = (ymax / 1000) * imgHeight;
      let pixelXmax = (xmax / 1000) * imgWidth;

      // Handle fallback or invalid boxes
      if (pixelXmax <= pixelXmin || pixelYmax <= pixelYmin) {
        pixelXmin = 0;
        pixelYmin = 0;
        pixelXmax = imgWidth;
        pixelYmax = imgHeight;
      }

      let cropX = pixelXmin - padding;
      let cropY = pixelYmin - padding;
      let cropWidth = (pixelXmax - pixelXmin) + (padding * 2);
      let cropHeight = (pixelYmax - pixelYmin) + (padding * 2);

      // Clamping crop area inside the actual image dimensions
      if (cropX < 0) {
        cropWidth += cropX; // reduce width since we're pushing X to 0
        cropX = 0;
      }
      if (cropY < 0) {
        cropHeight += cropY; // reduce height since we're pushing Y to 0
        cropY = 0;
      }
      if (cropX + cropWidth > imgWidth) {
        cropWidth = imgWidth - cropX;
      }
      if (cropY + cropHeight > imgHeight) {
        cropHeight = imgHeight - cropY;
      }

      // Set canvas dimension based on the crop size (maintains natural ratio or set max size)
      canvas.width = cropWidth;
      canvas.height = cropHeight;

      // Clear and draw crop
      ctx.clearRect(0, 0, cropWidth, cropHeight);
      ctx.drawImage(
        img,
        cropX,
        cropY,
        cropWidth,
        cropHeight,
        0,
        0,
        cropWidth,
        cropHeight
      );

      setLoading(false);
    };

    img.onerror = () => {
      setError(true);
      setLoading(false);
    };
  }, [imageSrc, box_2d, padding]);

  return (
    <div className={`relative flex items-center justify-center bg-gray-900 border border-gray-200 rounded-lg overflow-hidden min-h-[160px] ${className}`}>
      {loading && (
        <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900/80 z-10 text-gray-300 gap-2">
          <div className="w-6 h-6 border-2 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <span className="text-xs font-mono">인식 영역 자르는 중...</span>
        </div>
      )}

      {error ? (
        <div className="p-4 text-center text-gray-400 text-sm">
          <span>이미지를 확대할 수 없습니다</span>
        </div>
      ) : (
        <canvas
          ref={canvasRef}
          className="w-full h-auto max-h-[220px] object-contain block select-none"
        />
      )}
    </div>
  );
}
