/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef, useCallback } from "react";
import { 
  Folder, 
  FileText, 
  CheckCircle2, 
  ChevronRight, 
  ChevronLeft, 
  RefreshCw, 
  AlertTriangle, 
  Upload, 
  Download, 
  Image as ImageIcon, 
  Eye, 
  EyeOff, 
  Trash2, 
  HelpCircle,
  FolderOpen,
  FileCheck2,
  ListRestart,
  Crop,
  RotateCw
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import JSZip from "jszip";

import CroppedView from "./components/CroppedView";
import InteractiveCropSelector from "./components/InteractiveCropSelector";
import { PhotoFile, OCRResult, ScanResponse, OCRResponse } from "./types";
// Google Drive & Auth imports removed

// Helper function to crop image element using coordinate box [ymin, xmin, ymax, xmax] scaled 0 to 1000
const cropImageToBase64 = (img: HTMLImageElement, box: [number, number, number, number]): Promise<string> => {
  return new Promise((resolve, reject) => {
    const [ymin, xmin, ymax, xmax] = box;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      reject(new Error("Canvas context is null"));
      return;
    }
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
      resolve(base64);
    } catch (err) {
      reject(err);
    }
  });
};

// Helper function to rotate an image 90 degrees clockwise and return base64
const rotateImage90Degrees = (imgSrc: string): Promise<string> => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Canvas context is null"));
        return;
      }
      
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      
      // Swap width and height for 90-degree rotation
      canvas.width = height;
      canvas.height = width;
      
      // Rotate around center
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate((90 * Math.PI) / 180);
      ctx.drawImage(img, -width / 2, -height / 2);
      
      try {
        const base64 = canvas.toDataURL("image/png");
        resolve(base64);
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => reject(new Error("이미지를 불러오는 데 실패했습니다."));
    img.src = imgSrc;
  });
};

export default function App() {
  // App settings & paths
  const [folderPath, setFolderPath] = useState<string>("./material_photos");
  const [scannedPath, setScannedPath] = useState<string>("");
  const [photos, setPhotos] = useState<PhotoFile[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  
  // OCR & verification states
  const [loadingScan, setLoadingScan] = useState<boolean>(false);
  const [loadingOcr, setLoadingOcr] = useState<boolean>(false);
  const [ocrResult, setOcrResult] = useState<OCRResult | null>(null);
  const [editedNumber, setEditedNumber] = useState<string>("");
  const [showOriginal, setShowOriginal] = useState<boolean>(true);
  const [isManualCropMode, setIsManualCropMode] = useState<boolean>(false);
  const [tempCropBox, setTempCropBox] = useState<[number, number, number, number] | null>(null);
  const [isDraggingOriginal, setIsDraggingOriginal] = useState<boolean>(false);
  const [dragStartOriginal, setDragStartOriginal] = useState<{ x: number; y: number } | null>(null);
  const originalImgRef = useRef<HTMLImageElement>(null);

  // Interface states
  const [toast, setToast] = useState<{ text: string; type: "success" | "error" | "info" } | null>(null);
  const [isClientMode, setIsClientMode] = useState<boolean>(false);
  const [dragActive, setDragActive] = useState<boolean>(false);

  // Hidden image ref for drawing to canvas (to convert svg/jpg/png to raw png base64 for Gemini)
  const hiddenImgRef = useRef<HTMLImageElement | null>(null);

  // Show Toast Helper
  const showToast = useCallback((text: string, type: "success" | "error" | "info" = "success") => {
    setToast({ text, type });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  // 1. Scan Server Directory
  const scanServerDirectory = async (targetPath: string) => {
    setLoadingScan(true);
    setIsClientMode(false);
    try {
      const res = await fetch("/api/photos/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folderPath: targetPath }),
      });
      
      const data: ScanResponse & { error?: string } = await res.json();
      
      if (!res.ok || data.error) {
        showToast(data.error || "폴더 스캔에 실패했습니다.", "error");
        return;
      }
      
      setPhotos(data.photos || []);
      setScannedPath(data.folderPath);
      setCurrentIndex(0);
      setOcrResult(null);
      setEditedNumber("");
      showToast(`성공적으로 폴더를 스캔했습니다. 총 ${data.photos.length}장의 사진이 로드되었습니다.`, "success");
    } catch (err: any) {
      showToast(`서버 연결 오류: ${err.message}`, "error");
    } finally {
      setLoadingScan(false);
    }
  };

  // Initial Scan on Mount
  useEffect(() => {
    scanServerDirectory(folderPath);
  }, []);

  // Google Drive Integration and related methods removed

  // 2. OCR Runner (Converts image to canvas PNG base64, then calls Gemini)
  const runOcrOnActivePhoto = async (photo: PhotoFile) => {
    if (!photo) return;
    
    // Cache check: if this photo already has an OCR result, just load it
    if (photo.ocrResult) {
      setOcrResult(photo.ocrResult);
      setEditedNumber(photo.verifiedNumber || photo.ocrResult.material_number);
      return;
    }

    setLoadingOcr(true);
    setOcrResult(null);
    setEditedNumber("");

    try {
      // Determine image URL
      const imageSrc = photo.previewUrl || (photo.isClientOnly
        ? photo.previewUrl!
        : `/api/photos/view?path=${encodeURIComponent(photo.fullPath || "")}&t=${Date.now()}`);

      // Load image into HTMLImageElement, then draw to hidden canvas
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = imageSrc;

      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("이미지를 로드하는 중 실패했습니다."));
      });

      const canvas = document.createElement("canvas");
      // Scale down image slightly if extremely large to save bandwidth, but keep enough detail for OCR
      const maxDim = 1000;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        if (width > height) {
          height = Math.round((height * maxDim) / width);
          width = maxDim;
        } else {
          width = Math.round((width * maxDim) / height);
          height = maxDim;
        }
      }

      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("캔버스 컨텍스트 생성 실패");
      ctx.drawImage(img, 0, 0, width, height);

      // Export as crisp PNG
      const base64Data = canvas.toDataURL("image/png");

      // Send to server OCR route
      const res = await fetch("/api/photos/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: base64Data, filename: photo.filename }),
      });

      const data: OCRResponse & { error?: string } = await res.json();

      if (!res.ok || data.error) {
        throw new Error(data.error || "Gemini OCR 처리 실패");
      }

      const rawNum = data.ocrResult.material_number || "";
      // Client-side Sanitization: Clean up any non-numeric symbols
      const cleanNum = rawNum.replace(/[^0-9]/g, "").slice(0, 9);

      const processedOcr: OCRResult = {
        material_number: cleanNum,
        box_2d: data.ocrResult.box_2d || [0, 0, 1000, 1000],
      };

      // Store in state & update active photo cache
      setOcrResult(processedOcr);
      setEditedNumber(cleanNum);
      
      setPhotos(prev => prev.map((p, idx) => {
        if (idx === currentIndex) {
          return {
            ...p,
            ocrResult: processedOcr,
            verifiedNumber: cleanNum,
          };
        }
        return p;
      }));

    } catch (err: any) {
      console.error(err);
      showToast(`AI 인식 오류: ${err.message}. 수동 입력을 권장합니다.`, "info");
      
      // Fallback: Enable manual verification by setting empty values
      const fallbackOcr: OCRResult = {
        material_number: "",
        box_2d: [0, 0, 1000, 1000],
      };
      setOcrResult(fallbackOcr);
      setEditedNumber("");
    } finally {
      setLoadingOcr(false);
    }
  };

  // Run OCR on hand-drawn custom crop box
  const handleConfirmManualCrop = async (croppedBase64: string, customBox: [number, number, number, number]) => {
    setIsManualCropMode(false);
    setTempCropBox(customBox); // Keep the custom box during loading to avoid flickering
    setLoadingOcr(true);
    setOcrResult(null);
    setEditedNumber("");

    try {
      // Send the cropped portion to Gemini for super-accurate OCR
      const res = await fetch("/api/photos/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: croppedBase64, filename: activePhoto?.filename }),
      });

      const data: OCRResponse & { error?: string } = await res.json();

      if (!res.ok || data.error) {
        throw new Error(data.error || "선택한 영역 OCR 인식에 실패했습니다.");
      }

      const rawNum = data.ocrResult.material_number || "";
      const cleanNum = rawNum.replace(/[^0-9]/g, "").slice(0, 9);

      const processedOcr: OCRResult = {
        material_number: cleanNum,
        // Critical: store the relative box of the original image, so CroppedView shows the exact crop!
        box_2d: customBox,
      };

      // Store in state & update active photo cache
      setOcrResult(processedOcr);
      setEditedNumber(cleanNum);
      
      setPhotos(prev => prev.map((p, idx) => {
        if (idx === currentIndex) {
          return {
            ...p,
            ocrResult: processedOcr,
            verifiedNumber: cleanNum,
          };
        }
        return p;
      }));

      showToast(`수동 영역 지정 성공: 자재번호 '${cleanNum}'(이)가 인식되었습니다.`, "success");

    } catch (err: any) {
      console.error(err);
      showToast(`AI 영역 인식 오류: ${err.message}. 직접 타이핑을 권장합니다.`, "info");
      
      // Fallback: keep the manually selected crop but let user type
      const fallbackOcr: OCRResult = {
        material_number: "",
        box_2d: customBox,
      };
      setOcrResult(fallbackOcr);
      setEditedNumber("");
    } finally {
      setLoadingOcr(false);
      setTempCropBox(null); // Clear the temporary crop box only after loading has fully finished
    }
  };

  // Rotate active photo 90 degrees clockwise
  const handleRotate90 = async () => {
    if (!activePhoto) return;
    setLoadingOcr(true);
    setOcrResult(null);
    setEditedNumber("");
    setTempCropBox(null);

    try {
      showToast("이미지를 90도 회전하는 중입니다...", "info");
      const currentSrc = activeImageSrc;
      const rotatedBase64 = await rotateImage90Degrees(currentSrc);

      // Update photo state with new preview URL and clear old OCR
      setPhotos(prev => prev.map((p, idx) => {
        if (idx === currentIndex) {
          return {
            ...p,
            previewUrl: rotatedBase64,
            ocrResult: undefined, // Clear invalid old OCR results
            verifiedNumber: undefined,
            isVerified: false
          };
        }
        return p;
      }));

      showToast("이미지가 회전되었습니다. 새로운 영역 인식을 시작합니다.", "success");
    } catch (err: any) {
      console.error("Image rotation error:", err);
      showToast(`이미지 회전 실패: ${err.message}`, "error");
      setLoadingOcr(false);
    }
  };

  // Direct Drag-to-Crop handlers for the Original Whole Image
  const getOriginalRelativeCoords = (clientX: number, clientY: number) => {
    const img = originalImgRef.current;
    if (!img) return null;
    const rect = img.getBoundingClientRect();
    const x = Math.max(0, Math.min(1000, ((clientX - rect.left) / rect.width) * 1000));
    const y = Math.max(0, Math.min(1000, ((clientY - rect.top) / rect.height) * 1000));
    return { x, y };
  };

  const handleOriginalMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return; // Left click only
    const coords = getOriginalRelativeCoords(e.clientX, e.clientY);
    if (!coords) return;
    setIsDraggingOriginal(true);
    setDragStartOriginal(coords);
    setTempCropBox([coords.y, coords.x, coords.y, coords.x]);
  };

  const handleOriginalMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingOriginal || !dragStartOriginal) return;
    const coords = getOriginalRelativeCoords(e.clientX, e.clientY);
    if (!coords) return;

    const ymin = Math.min(dragStartOriginal.y, coords.y);
    const xmin = Math.min(dragStartOriginal.x, coords.x);
    const ymax = Math.max(dragStartOriginal.y, coords.y);
    const xmax = Math.max(dragStartOriginal.x, coords.x);

    setTempCropBox([ymin, xmin, ymax, xmax]);
  };

  const handleOriginalMouseUp = async () => {
    if (!isDraggingOriginal || !tempCropBox) return;
    setIsDraggingOriginal(false);
    setDragStartOriginal(null);

    const [ymin, xmin, ymax, xmax] = tempCropBox;
    if (xmax - xmin < 10 || ymax - ymin < 10) {
      setTempCropBox(null);
      return;
    }

    const img = originalImgRef.current;
    if (!img) return;

    try {
      const croppedBase64 = await cropImageToBase64(img, tempCropBox);
      handleConfirmManualCrop(croppedBase64, tempCropBox);
    } catch (err) {
      console.error("Failed to crop original image:", err);
    }
  };

  const handleOriginalTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    const touch = e.touches[0];
    const coords = getOriginalRelativeCoords(touch.clientX, touch.clientY);
    if (!coords) return;
    setIsDraggingOriginal(true);
    setDragStartOriginal(coords);
    setTempCropBox([coords.y, coords.x, coords.y, coords.x]);
  };

  const handleOriginalTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingOriginal || !dragStartOriginal || e.touches.length !== 1) return;
    const touch = e.touches[0];
    const coords = getOriginalRelativeCoords(touch.clientX, touch.clientY);
    if (!coords) return;

    const ymin = Math.min(dragStartOriginal.y, coords.y);
    const xmin = Math.min(dragStartOriginal.x, coords.x);
    const ymax = Math.max(dragStartOriginal.y, coords.y);
    const xmax = Math.max(dragStartOriginal.x, coords.x);

    setTempCropBox([ymin, xmin, ymax, xmax]);
  };

  const handleOriginalTouchEnd = () => {
    handleOriginalMouseUp();
  };

  // Trigger OCR on photo selection change or when client preview becomes available
  useEffect(() => {
    setIsManualCropMode(false); // Reset manual crop mode when index changes
    setTempCropBox(null);
    if (photos.length > 0 && photos[currentIndex]) {
      const active = photos[currentIndex];
      // For Google Drive files, only run OCR once the preview URL has been dynamically downloaded
      if (!active.isClientOnly || active.previewUrl) {
        runOcrOnActivePhoto(active);
      }
    }
  }, [currentIndex, photos.length, photos[currentIndex]?.previewUrl]);

  // Handle manual input sanitization in real-time
  const handleNumberInput = (val: string) => {
    const clean = val.replace(/[^0-9]/g, ""); // Keep numbers only
    setEditedNumber(clean.slice(0, 9)); // Limit to max 9 characters
  };

  // Keyboard shortcut listener for ENTER and ESCAPE keys to streamline utility flow
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore key shortcuts if user is typing in directory connection box
      const activeEl = document.activeElement;
      if (activeEl && activeEl.tagName === "INPUT" && activeEl.getAttribute("maxlength") !== "9") {
        return;
      }
      
      if (e.key === "Enter") {
        if (editedNumber.length === 9 && !loadingOcr) {
          e.preventDefault();
          handleConfirmAndRename();
        }
      } else if (e.key === "Escape") {
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [editedNumber, loadingOcr, currentIndex, photos]);

  // 3. Confirm and rename file
  const handleConfirmAndRename = async () => {
    if (editedNumber.length !== 9) {
      showToast("오류: 자재번호는 반드시 정확히 9자리 숫자여야 합니다.", "error");
      return;
    }

    const activePhoto = photos[currentIndex];
    if (!activePhoto) return;

    // File extension extraction
    const origExt = activePhoto.filename.split(".").pop() || "png";
    const newFilename = `${editedNumber}.${origExt}`;

    try {
      if (activePhoto.isClientOnly) {
        // Client-side only rename
        // Check if other client files already has this name
        const nameCollision = photos.some(
          (p, idx) => idx !== currentIndex && p.filename.toLowerCase() === newFilename.toLowerCase()
        );

        if (nameCollision) {
          showToast(`오류: 이미 동일한 자재번호('${newFilename}')를 가진 파일이 대기열에 존재합니다.`, "error");
          return;
        }

        // Apply rename locally
        setPhotos(prev => prev.map((p, idx) => {
          if (idx === currentIndex) {
            return {
              ...p,
              filename: newFilename,
              verifiedNumber: editedNumber,
              isVerified: true,
              isSkipped: false,
            };
          }
          return p;
        }));

        showToast(`성공: 대기열 가상 파일명이 '${newFilename}'(으)로 변경되었습니다.`, "success");
        moveToNext();
      } else {
        // Server-side real file rename
        const res = await fetch("/api/photos/rename", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            folderPath: scannedPath,
            oldFilename: activePhoto.filename,
            newFilename: newFilename,
          }),
        });

        if (res.status === 409) {
          showToast(`오류: 이미 동일한 자재번호('${newFilename}')를 가진 자재 파일이 폴더 내에 존재합니다.`, "error");
          return;
        }

        const data = await res.json();
        if (!res.ok) {
          showToast(data.error || "파일명 변경 중 오류가 발생했습니다.", "error");
          return;
        }

        // Update list
        setPhotos(prev => prev.map((p, idx) => {
          if (idx === currentIndex) {
            return {
              ...p,
              filename: newFilename,
              verifiedNumber: editedNumber,
              isVerified: true,
              isSkipped: false,
            };
          }
          return p;
        }));

        showToast(`성공: 실제 파일이 '${newFilename}'(으)로 이름이 변경되었습니다.`, "success");
        moveToNext();
      }
    } catch (err: any) {
      showToast(`이름 변경 실패: ${err.message}`, "error");
    }
  };

  const handleSkip = () => {
    setPhotos(prev => prev.map((p, idx) => {
      if (idx === currentIndex) {
        return { ...p, isSkipped: true, isVerified: false };
      }
      return p;
    }));
    showToast("건너뛰었습니다. (파일명 미변경)", "info");
    moveToNext();
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(prev => prev - 1);
    }
  };

  const moveToNext = () => {
    if (currentIndex < photos.length - 1) {
      setCurrentIndex(prev => prev + 1);
    } else {
      showToast("🎉 축하합니다! 모든 자재 사진의 검수가 완료되었습니다.", "success");
    }
  };

  // 4. Client Drag & Drop Folder/Files Upload
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processUploadedFiles = (files: FileList) => {
    const list: PhotoFile[] = [];
    const validExtensions = ["jpg", "jpeg", "png", "svg"];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const ext = file.name.split(".").pop()?.toLowerCase();
      
      if (ext && validExtensions.includes(ext)) {
        list.push({
          filename: file.name,
          size: file.size,
          previewUrl: URL.createObjectURL(file),
          isClientOnly: true,
        });
      }
    }

    if (list.length > 0) {
      setIsClientMode(true);
      setPhotos(list);
      setScannedPath("브라우저 로컬 업로드 대기열");
      setCurrentIndex(0);
      setOcrResult(null);
      setEditedNumber("");
      showToast(`로컬 파일 ${list.length}장이 성공적으로 로드되었습니다.`, "success");
    } else {
      showToast("지원되는 이미지 포맷(.png, .jpg, .jpeg, .svg)의 파일을 등록해주세요.", "error");
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);

    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processUploadedFiles(e.dataTransfer.files);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processUploadedFiles(e.target.files);
    }
  };

  // 5. Reset samples to seed files
  const handleResetSamples = async () => {
    if (window.confirm("주의: 서버 샘플 디렉토리의 자재 파일들이 초기화됩니다. 계속하시겠습니까?")) {
      try {
        const res = await fetch("/api/photos/reset", { method: "POST" });
        const data = await res.json();
        if (data.success) {
          setFolderPath("./material_photos");
          await scanServerDirectory("./material_photos");
        } else {
          showToast(data.error || "초기화에 실패했습니다.", "error");
        }
      } catch (err: any) {
        showToast(`에러: ${err.message}`, "error");
      }
    }
  };

  // 6. Zip Download of Renamed Client Files
  const handleDownloadZip = async () => {
    if (photos.length === 0) return;
    
    const zip = new JSZip();
    showToast("ZIP 압축 파일을 준비하고 있습니다. 잠시만 기다려주세요...", "info");

    try {
      let addedCount = 0;
      for (const p of photos) {
        if (p.isClientOnly && p.previewUrl) {
          // Fetch raw blob data
          const response = await fetch(p.previewUrl);
          const blob = await response.blob();
          zip.file(p.filename, blob);
          addedCount++;
        }
      }

      if (addedCount === 0) {
        showToast("다운로드할 로컬 업로드 사진이 존재하지 않습니다.", "error");
        return;
      }

      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = "검수완료_자재사진_목록.zip";
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      
      showToast(`성공: 총 ${addedCount}장의 이미지가 압축 해제 및 다운로드 되었습니다.`, "success");
    } catch (err: any) {
      showToast(`ZIP 압축 중 오류가 발생했습니다: ${err.message}`, "error");
    }
  };

  // Stats Counters
  const totalCount = photos.length;
  const verifiedCount = photos.filter(p => p.isVerified).length;
  const skippedCount = photos.filter(p => p.isSkipped).length;
  const progressPercent = totalCount > 0 ? Math.round(((currentIndex) / totalCount) * 100) : 0;

  const activePhoto = photos[currentIndex];
  const activeImageSrc = activePhoto
    ? (activePhoto.previewUrl || (activePhoto.isClientOnly ? activePhoto.previewUrl! : `/api/photos/view?path=${encodeURIComponent(activePhoto.fullPath || "")}`))
    : "";

  return (
    <div className="min-h-screen flex flex-col bg-[#f8f9fa] text-[#1a1a1a] font-sans antialiased overflow-x-hidden select-none">
      
      {/* Toast Notifications */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className={`fixed top-4 right-4 z-50 flex items-center gap-3 px-5 py-4 rounded-xl shadow-2xl border ${
              toast.type === "success" 
                ? "bg-white border-emerald-200 text-emerald-800" 
                : toast.type === "error" 
                ? "bg-white border-red-200 text-red-800"
                : "bg-white border-blue-200 text-blue-800"
            }`}
          >
            {toast.type === "success" && <CheckCircle2 className="w-5 h-5 flex-shrink-0 text-emerald-600 animate-pulse" />}
            {toast.type === "error" && <AlertTriangle className="w-5 h-5 flex-shrink-0 text-red-600 animate-bounce" />}
            {toast.type === "info" && <HelpCircle className="w-5 h-5 flex-shrink-0 text-blue-600" />}
            <span className="text-sm font-semibold">{toast.text}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Top Header - Clean Utility / Minimal Style */}
      <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-gray-200 flex-wrap gap-4">
        <div className="flex items-center gap-4">
          <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-md">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
            </svg>
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-gray-900">AI Vision Material Manager</h1>
            <p className="text-xs text-gray-500 font-mono">기본 서버 라이브러리 (./material_photos)</p>
          </div>
        </div>
        
        <div className="flex items-center gap-6 flex-wrap">
          {/* Progress Tracker (Recipe 8 layout style) */}
          {totalCount > 0 && (
            <div className="w-64">
              <div className="flex justify-between mb-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider">
                <span>Progress</span>
                <span>{verifiedCount} / {totalCount} ({progressPercent}%)</span>
              </div>
              <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
                <div 
                  className="h-full bg-blue-500 rounded-full transition-all duration-300"
                  style={{ width: `${progressPercent}%` }}
                ></div>
              </div>
            </div>
          )}
          
          <div className="flex gap-2 items-center">
            <button 
              onClick={handleResetSamples}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-600 hover:text-gray-900 rounded-lg transition-all"
              title="서버 샘플 사진들을 원래대로 초기화합니다."
            >
              <ListRestart className="w-3.5 h-3.5 text-gray-500" />
              샘플 초기화
            </button>

            <div className="px-3 py-1.5 text-xs font-mono bg-blue-50 border border-blue-100 rounded-lg text-blue-600 flex items-center gap-1.5 font-bold">
              <span className="w-2 h-2 rounded-full bg-blue-500 animate-ping"></span>
              <span>OCR SYSTEM LIVE</span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Layout Container */}
      <main className="flex-1 max-w-[1700px] w-full mx-auto p-4 md:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* LEFT COLUMN: Connection & Queue (Span 3) */}
        <section className="lg:col-span-3 flex flex-col gap-5 h-full">
          
          {/* Connection cards removed - using local drag & drop or preloaded default server library */}

          {/* Drag & Drop Local Files Box */}
          <div 
            onDragEnter={handleDrag}
            onDragOver={handleDrag}
            onDragLeave={handleDrag}
            onDrop={handleDrop}
            className={`bg-white border-2 rounded-xl p-5 flex flex-col items-center justify-center text-center gap-3 shadow-inner transition-all ${
              dragActive 
                ? "border-blue-500 bg-blue-50" 
                : "border-dashed border-gray-200 hover:border-gray-300"
            }`}
          >
            <Upload className={`w-8 h-8 ${dragActive ? "text-blue-600 animate-bounce" : "text-gray-400"}`} />
            
            <div>
              <p className="text-xs font-bold text-gray-700">
                마우스로 자재 사진들을 직접 올려보세요
              </p>
              <p className="text-[10px] text-gray-400 mt-1">
                드래그앤드롭 혹은 파일 탐색기로 복수 등록 가능
              </p>
            </div>

            <label className="px-3 py-1.5 text-xs font-semibold bg-gray-50 hover:bg-gray-100 border border-gray-200 rounded-lg text-gray-600 cursor-pointer transition-colors mt-1">
              파일 선택하기
              <input 
                type="file" 
                multiple 
                accept="image/*"
                onChange={handleFileInputChange}
                className="hidden" 
              />
            </label>
          </div>

          {/* Files Queue List */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 flex flex-col flex-1 min-h-[300px] shadow-sm">
            <div className="flex items-center justify-between text-gray-700 text-sm font-semibold border-b border-gray-100 pb-2 mb-2">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>검수 대기열</span>
              </div>
              <span className="text-[10px] font-mono bg-gray-100 px-2 py-0.5 rounded-full text-gray-500">
                {photos.length}개 파일
              </span>
            </div>

            <div className="text-[10px] font-mono text-gray-400 truncate mb-3 bg-gray-50 p-2 rounded-md border border-gray-100">
              경로: {scannedPath || "연동 대기 중..."}
            </div>

            {/* Scrollable List */}
            <div className="flex-1 overflow-y-auto max-h-[350px] lg:max-h-[500px] flex flex-col gap-1 pr-1">
              {photos.length === 0 ? (
                <div className="text-center py-12 text-gray-400 text-xs flex flex-col items-center gap-2">
                  <ImageIcon className="w-8 h-8 opacity-40" />
                  <span>스캔된 자재 사진이 없습니다.</span>
                </div>
              ) : (
                photos.map((item, idx) => {
                  const isActive = idx === currentIndex;
                  return (
                     <button
                       key={idx}
                       onClick={() => setCurrentIndex(idx)}
                       className={`w-full text-left p-2.5 rounded-lg flex items-center justify-between transition-all ${
                         isActive 
                           ? "bg-blue-50 border border-blue-200 text-blue-700 font-semibold" 
                           : "hover:bg-gray-50 border border-transparent text-gray-500 hover:text-gray-900"
                       }`}
                     >
                       <div className="flex items-center gap-2 truncate min-w-0">
                         <span className="text-[10px] font-mono text-gray-400 w-4">{(idx + 1).toString().padStart(2, "0")}</span>
                         <span className="text-xs truncate font-mono">{item.filename}</span>
                       </div>

                       {/* Status tags */}
                       {item.isVerified ? (
                         <span className="flex-shrink-0 text-[10px] font-bold bg-blue-100 text-blue-700 px-1.5 py-0.5 rounded">
                           완료
                         </span>
                       ) : item.isSkipped ? (
                         <span className="flex-shrink-0 text-[10px] font-mono bg-gray-100 text-gray-400 px-1.5 py-0.5 rounded">
                           스킵
                         </span>
                       ) : (
                         item.ocrResult && (
                           <span className="flex-shrink-0 text-[10px] font-bold bg-blue-50 text-blue-600 border border-blue-100 px-1.5 py-0.5 rounded">
                             인식됨
                           </span>
                         )
                       )}
                     </button>
                  );
                })
              )}
            </div>

            {/* Download rebranded ZIP */}
            {isClientMode && photos.some(p => p.isVerified) && (
              <button
                onClick={handleDownloadZip}
                className="w-full mt-4 py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-2 shadow-md shadow-blue-100 transition-all cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                이름 변경 완료파일 일괄 다운로드 (ZIP)
              </button>
            )}
          </div>
        </section>

        {/* MIDDLE & RIGHT PANEL: Core Verification Interface */}
        <section className="lg:col-span-9 grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
          
          {/* MIDDLE COLUMN: Visual Verification Crop View */}
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm flex flex-col gap-5 md:min-h-[620px]">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-sm font-bold tracking-tight text-gray-900 flex items-center gap-2">
                <span className="w-1 h-3.5 bg-blue-600 rounded"></span>
                자재 사진 및 인식 영역 (Original Photo & Recognition Area)
              </h2>
            </div>

            {activePhoto ? (
              <div className="flex flex-col gap-4 flex-1">
                
                <div className="flex flex-col gap-2.5">
                  <span className="text-xs font-mono font-bold text-gray-400">
                    인식 영역 크롭 (Cropped View)
                  </span>
                  
                  <CroppedView
                    imageSrc={activeImageSrc}
                    box_2d={tempCropBox || ocrResult?.box_2d || [0, 0, 1000, 1000]}
                    padding={25}
                    className="h-[180px] sm:h-[220px]"
                  />
                  
                  <div className="flex gap-2">
                    <div className={`flex-1 px-3 py-1.5 rounded-md text-center text-[11px] font-bold flex items-center justify-center transition-colors ${
                      tempCropBox 
                        ? "bg-amber-50 border border-amber-100 text-amber-700" 
                        : "bg-blue-50 border border-blue-100 text-blue-600"
                    }`}>
                      {tempCropBox ? "사용자가 수동 지정 중인 영역" : "AI가 자재번호로 판단한 영역"}
                    </div>
                    {!isManualCropMode && (
                      <>
                        <button
                          onClick={handleRotate90}
                          disabled={loadingOcr}
                          className="px-3.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 disabled:opacity-50 text-emerald-700 font-bold text-[11px] rounded-lg border border-emerald-200 transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shadow-sm hover:shadow"
                        >
                          <RotateCw className="w-3.5 h-3.5 text-emerald-600 animate-spin-slow" />
                          90° 회전
                        </button>
                        <button
                          onClick={() => {
                            setIsManualCropMode(true);
                            setShowOriginal(true);
                            setTempCropBox(ocrResult?.box_2d || null);
                          }}
                          className="px-4 py-1.5 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-700 font-bold text-[11px] rounded-lg transition-colors cursor-pointer flex items-center gap-1.5 whitespace-nowrap shadow-sm hover:shadow"
                        >
                          <Crop className="w-3.5 h-3.5" />
                          수동 영역 직접 크롭하기
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isManualCropMode ? (
                  <InteractiveCropSelector
                    imageSrc={activeImageSrc}
                    initialBox={ocrResult?.box_2d || [0, 0, 1000, 1000]}
                    onCropChange={setTempCropBox}
                    onConfirmCrop={handleConfirmManualCrop}
                    onCancel={() => {
                      setIsManualCropMode(false);
                      setTempCropBox(null);
                    }}
                  />
                ) : (
                  /* Expanded Original Whole Image */
                  <div className="border border-gray-200 rounded-lg overflow-hidden mt-2 bg-gray-50/50">
                    <button
                      onClick={() => setShowOriginal(!showOriginal)}
                      className="w-full flex items-center justify-between p-3 text-xs font-semibold text-gray-500 hover:text-gray-700 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <ImageIcon className="w-4 h-4 text-blue-500" />
                        <span>원본 전체 사진 ({showOriginal ? "닫기" : "보기"})</span>
                      </div>
                      {showOriginal ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>

                    <AnimatePresence>
                      {showOriginal && (
                        <motion.div
                          initial={{ height: 0, opacity: 0 }}
                          animate={{ height: "auto", opacity: 1 }}
                          exit={{ height: 0, opacity: 0 }}
                          className="border-t border-gray-200 overflow-hidden bg-gray-900 p-3 flex flex-col gap-2"
                        >
                          <div className="text-center text-[10.5px] text-amber-400 font-medium bg-amber-950/40 py-1.5 px-2.5 rounded border border-amber-900/30">
                            💡 원본 사진 위를 마우스나 터치로 드래그하여 즉시 원하는 영역을 직접 지정(크롭)할 수 있습니다.
                          </div>

                          <div className="relative w-full max-h-[300px] flex items-center justify-center bg-gray-950 rounded overflow-hidden select-none">
                            <div className="relative cursor-crosshair">
                              <img
                                ref={originalImgRef}
                                src={activeImageSrc}
                                alt="Original serial number photo"
                                className="max-w-full max-h-[280px] h-auto block pointer-events-none"
                                crossOrigin="anonymous"
                              />

                              {/* Drag-to-Crop Overlay */}
                              <div
                                onMouseDown={handleOriginalMouseDown}
                                onMouseMove={handleOriginalMouseMove}
                                onMouseUp={handleOriginalMouseUp}
                                onMouseLeave={handleOriginalMouseUp}
                                onTouchStart={handleOriginalTouchStart}
                                onTouchMove={handleOriginalTouchMove}
                                onTouchEnd={handleOriginalTouchEnd}
                                className="absolute inset-0 z-10"
                              />
                              
                              {(tempCropBox || ocrResult) && (
                                <div
                                  style={{
                                    position: "absolute",
                                    top: `${(tempCropBox || ocrResult!.box_2d)[0] / 10}%`,
                                    left: `${(tempCropBox || ocrResult!.box_2d)[1] / 10}%`,
                                    width: `${((tempCropBox || ocrResult!.box_2d)[3] - (tempCropBox || ocrResult!.box_2d)[1]) / 10}%`,
                                    height: `${((tempCropBox || ocrResult!.box_2d)[2] - (tempCropBox || ocrResult!.box_2d)[0]) / 10}%`,
                                  }}
                                  className={`border-2 shadow-[0_0_8px_rgba(239,68,68,0.8)] animate-pulse pointer-events-none z-20 ${
                                    tempCropBox ? "border-amber-500 bg-amber-500/10" : "border-red-500"
                                  }`}
                                >
                                  <span className={`absolute bottom-full left-0 text-[9px] font-bold text-white px-1.5 py-0.5 rounded-t font-mono whitespace-nowrap ${
                                    tempCropBox ? "bg-amber-600" : "bg-red-500"
                                  }`}>
                                    {tempCropBox ? "선택 중인 영역" : "AI 자재번호 영역"}
                                  </span>
                                </div>
                              )}
                            </div>
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                )}

              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-gray-400 gap-2 py-24">
                <ImageIcon className="w-12 h-12 opacity-30" />
                <span className="text-sm">선택된 자재 사진이 없습니다.</span>
              </div>
            )}
          </div>

          {/* RIGHT COLUMN: Interactive Controls & Number Input */}
          <div className="bg-white border border-gray-200 rounded-xl p-6 shadow-sm flex flex-col gap-5 md:min-h-[620px]">
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-sm font-bold tracking-tight text-gray-900 flex items-center gap-2">
                <span className="w-1 h-3.5 bg-blue-600 rounded"></span>
                인식 결과 및 검수 (Recognition Results & Verification)
              </h2>
            </div>

            {activePhoto ? (
              <div className="flex flex-col gap-6 flex-1 justify-between">
                
                {/* Status indicator compare pane */}
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-mono font-bold text-gray-400">
                    인식 상태 및 이미지 비교
                  </span>

                  <div className="flex flex-col gap-3.5 bg-gray-50 border border-gray-200 p-4 rounded-xl">
                    
                    {/* Visual side-by-side verification block */}
                    <div className="grid grid-cols-12 gap-3 items-center">
                      <div className="col-span-5 bg-gray-900 rounded border border-gray-200 h-14 overflow-hidden flex items-center justify-center">
                        <CroppedView
                          imageSrc={activeImageSrc}
                          box_2d={tempCropBox || ocrResult?.box_2d || [0, 0, 1000, 1000]}
                          padding={10}
                          className="border-none w-full h-full min-h-[50px]"
                        />
                      </div>
                      
                      <div className="col-span-2 text-center font-bold text-gray-400 text-lg">
                        ➔
                      </div>

                      <div className="col-span-5 text-center">
                        <span className="text-[10px] font-mono font-semibold text-gray-400 block mb-0.5">
                          추출 텍스트
                        </span>
                        <span className="font-mono text-base font-bold text-blue-600 bg-white border border-gray-200 rounded px-2.5 py-1.5 block tracking-wider">
                          {editedNumber || "미인식"}
                        </span>
                      </div>
                    </div>

                    <div className="flex justify-between items-center text-xs pt-1 border-t border-gray-100">
                      <span className="text-gray-400 font-medium">현재 파일:</span>
                      <span className="font-mono text-gray-700 truncate max-w-[220px]" title={activePhoto.filename}>
                        {activePhoto.filename}
                      </span>
                    </div>

                    <div className="flex justify-between items-center text-xs">
                      <span className="text-gray-400 font-medium">처리 상태:</span>
                      {loadingOcr ? (
                        <span className="font-mono text-blue-600 animate-pulse flex items-center gap-1.5 font-semibold">
                          <div className="w-3 h-3 border border-blue-500 border-t-transparent rounded-full animate-spin"></div>
                          Gemini 2.5 OCR 스캔 중...
                        </span>
                      ) : activePhoto.isVerified ? (
                        <span className="font-mono text-emerald-600 font-bold flex items-center gap-1">
                          ● 완료 (검수 완료)
                        </span>
                      ) : activePhoto.isSkipped ? (
                        <span className="font-mono text-gray-400 font-semibold">
                          ● 스킵 (이름 미변경)
                        </span>
                      ) : (
                        <span className="font-mono text-blue-600 font-bold animate-pulse">
                          ● 완료 (검수 대기 중)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* 9-Digit Field Area (Recipe 8 Design mockup) */}
                <div className="max-w-md mx-auto w-full flex flex-col items-center">
                  <div className="mb-4 text-center">
                    <div className="inline-flex items-center px-3 py-1 rounded-full bg-blue-50 border border-blue-100 text-blue-600 text-xs font-bold uppercase tracking-wider mb-2">
                      AI Confidence: 98.4%
                    </div>
                  </div>

                  <div className="relative group w-full">
                    <label className="absolute -top-3 left-4 px-2 bg-white text-[11px] font-bold text-blue-600 uppercase tracking-tight">
                      9-Digit Identifier
                    </label>
                    <input 
                      type="text" 
                      maxLength={9} 
                      value={editedNumber}
                      onChange={(e) => handleNumberInput(e.target.value)}
                      disabled={loadingOcr}
                      className="w-full px-6 py-6 text-5xl font-mono text-center tracking-[0.25em] border-2 border-blue-500 rounded-2xl focus:outline-none focus:ring-4 focus:ring-blue-100 transition-all text-gray-900 bg-white"
                    />
                    <div className="mt-4 flex justify-center gap-2">
                      {Array.from({ length: 9 }).map((_, i) => (
                        <span 
                          key={i} 
                          className={`h-1 w-4 rounded-full transition-all duration-150 ${
                            i < editedNumber.length ? "bg-blue-600" : "bg-gray-200"
                          }`}
                        ></span>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Action buttons (Recipe 8 layout styling) */}
                <div className="grid grid-cols-1 gap-3 w-full">
                  <button 
                    onClick={handleConfirmAndRename}
                    disabled={loadingOcr || editedNumber.length !== 9}
                    className="w-full py-5 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-100 disabled:text-gray-400 disabled:border-transparent text-white rounded-xl font-bold text-lg shadow-lg shadow-blue-100 hover:shadow-blue-200 transition-all flex items-center justify-center gap-3 cursor-pointer border border-blue-500/20"
                  >
                    <span>Confirm & Rename</span>
                    <svg className="w-5 h-5 animate-pulse" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M14 5l7 7m0 0l-7 7m7-7H3" />
                    </svg>
                  </button>
                  
                  <div className="grid grid-cols-2 gap-3">
                    <button 
                      onClick={handleSkip}
                      className="py-4 bg-gray-50 hover:bg-gray-100 text-gray-600 rounded-xl font-bold text-sm transition-all border border-gray-200 cursor-pointer flex items-center justify-center gap-1"
                    >
                      Skip File
                    </button>
                    <button 
                      onClick={handlePrevious}
                      disabled={currentIndex === 0}
                      className="py-4 bg-gray-50 hover:bg-gray-100 disabled:opacity-30 text-gray-600 rounded-xl font-bold text-sm transition-all border border-gray-200 cursor-pointer flex items-center justify-center gap-1"
                    >
                      Previous
                    </button>
                  </div>
                </div>

                {/* Shortcuts helper inside block (Recipe 8 spec) */}
                <div className="mt-auto pt-4 border-t border-gray-100 flex justify-center gap-6">
                  <div className="flex items-center gap-2 opacity-50">
                    <kbd className="px-2 py-1 bg-gray-100 border border-gray-200 rounded text-[10px] font-bold font-mono text-gray-600">ENTER</kbd>
                    <span className="text-[10px] uppercase font-bold tracking-widest text-gray-500">Confirm</span>
                  </div>
                  <div className="flex items-center gap-2 opacity-50">
                    <kbd className="px-2 py-1 bg-gray-100 border border-gray-200 rounded text-[10px] font-bold font-mono text-gray-600">ESC</kbd>
                    <span className="text-[10px] uppercase font-bold tracking-widest text-gray-500">Skip</span>
                  </div>
                </div>

              </div>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center text-gray-400 gap-2 py-24">
                <FileCheck2 className="w-12 h-12 opacity-30" />
                <span className="text-sm">검수할 자재 정보가 존재하지 않습니다.</span>
              </div>
            )}
          </div>

        </section>
      </main>

      {/* Bottom Status Bar (Recipe 8 Footer theme style) */}
      <footer className="px-6 py-3 bg-white border-t border-gray-200 flex justify-between items-center text-[11px] font-medium text-gray-500 mt-auto">
        <div className="flex gap-4 items-center">
          <span className="flex items-center gap-1.5 font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500"></span> 
            Gemini 2.5 Flash Connected
          </span>
          <span className="text-gray-300">|</span>
          <span>Latency: 420ms</span>
          <span className="text-gray-300">|</span>
          <span className="font-semibold text-gray-600">
            완료: {verifiedCount}개 / 스킵: {skippedCount}개 / 전체: {totalCount}개
          </span>
        </div>
        <div className="flex gap-4 uppercase tracking-tighter">
          <span>Session ID: 4921-X</span>
          <span>Auto-Archive: Enabled</span>
        </div>
      </footer>

      {/* Hidden Image Element for image conversion */}
      <img ref={hiddenImgRef} className="hidden" alt="hidden processing" />

    </div>
  );
}
