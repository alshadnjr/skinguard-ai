import React, { useRef, useState } from 'react';
import { api } from '../utils/api';

function loadPreview(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({ url: reader.result });
    reader.onerror = () => reject(new Error('Failed to read image file preview.'));
    reader.readAsDataURL(file);
  });
}

export default function ImagePicker({ image, onImagePick, onImageRemove, onError }) {
  const fileInputRef = useRef(null);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [isUploading, setIsUploading] = useState(false);

  const handleFile = async (f) => {
    if (!f) return;

    if (onError) onError(null);

    // Fast client-side preliminary check
    if (!['image/jpeg', 'image/png'].includes(f.type)) {
      if (onError) onError('Please choose a valid JPG or PNG image.');
      return;
    }
    if (f.size === 0) {
      if (onError) onError('Selected image file is empty (0 bytes). Please choose a valid photo.');
      return;
    }
    if (f.size > 10 * 1024 * 1024) {
      if (onError) onError('Image must be under 10 MB.');
      return;
    }

    try {
      // 1. Immediate client preview
      const localData = await loadPreview(f);

      // 2. Upload to server pipeline with real progress tracking
      setIsUploading(true);
      setUploadProgress(0);

      const formData = new FormData();
      formData.append('image', f);

      const res = await api.post('/uploads', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total) {
            const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
            setUploadProgress(percent);
          }
        },
      });

      const serverUrls = res.data; // { imageUrl, thumbUrl }

      onImagePick(f, {
        ...localData,
        serverImageUrl: serverUrls.imageUrl,
        serverThumbUrl: serverUrls.thumbUrl,
      });

      setUploadProgress(null);
    } catch (err) {
      const msg = err.message || 'Image upload failed. Please try again.';
      onImageRemove();
      if (onError) onError(msg);
    } finally {
      setIsUploading(false);
      setUploadProgress(null);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFile(e.dataTransfer.files[0]);
    }
  };

  return (
    <div>
      <input
        ref={fileInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,image/jpeg,image/png"
        hidden
        onChange={(e) => {
          if (e.target.files && e.target.files[0]) {
            handleFile(e.target.files[0]);
          }
          e.target.value = '';
        }}
      />

      {isUploading ? (
        <div style={{ padding: '24px', textAlign: 'center' }}>
          <div className="bar" style={{ height: '10px', borderRadius: '10px' }}>
            <b
              style={{
                width: `${uploadProgress || 10}%`,
                animation: 'none',
                transition: 'width 0.2s ease-in-out',
              }}
            />
          </div>
          <div className="mut" style={{ marginTop: '10px', fontSize: '13px' }}>
            Securely uploading image: {uploadProgress != null ? `${uploadProgress}%` : 'Processing...'}
          </div>
        </div>
      ) : image ? (
        <div>
          <img className="p" src={image.url} alt="Lesion / Wound preview" />
          <div className="row" style={{ justifyContent: 'center', marginTop: '10px' }}>
            <button
              type="button"
              className="btn o s"
              onClick={() => fileInputRef.current && fileInputRef.current.click()}
            >
              Replace
            </button>
            <button
              type="button"
              className="btn o s"
              onClick={onImageRemove}
            >
              Remove
            </button>
          </div>
        </div>
      ) : (
        <div
          className="drop"
          onClick={() => fileInputRef.current && fileInputRef.current.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
        >
          <div style={{ fontSize: '32px' }}>📷</div>
          <b>Click or drag a photo here</b>
          <div className="mut">JPG, JPEG or PNG · up to 10 MB · well lit, in focus</div>
        </div>
      )}
    </div>
  );
}
