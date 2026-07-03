export interface PhotoFile {
  filename: string;
  fullPath?: string;
  size?: number;
  updatedAt?: string | Date;
  // For client-uploaded local files
  previewUrl?: string;
  isClientOnly?: boolean;
  ocrResult?: OCRResult;
  verifiedNumber?: string;
  isVerified?: boolean;
  isSkipped?: boolean;
}

export interface OCRResult {
  material_number: string;
  box_2d: [number, number, number, number]; // [ymin, xmin, ymax, xmax] relative 0 to 1000
}

export interface ScanResponse {
  success: boolean;
  folderPath: string;
  photos: PhotoFile[];
}

export interface OCRResponse {
  success: boolean;
  ocrResult: OCRResult;
}
