import React, { useState, useEffect, useRef } from 'react';

/**
 * Normalizes image URLs to relative same-origin paths (/api/...)
 */
export function normalizeImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  return url.replace(/^http:\/\/(localhost|127\.0\.0\.1):5050/, '');
}

/**
 * Reusable SecureImage component with loading skeleton and error fallback + retry.
 */
export default function SecureImage({
  src,
  alt = 'Clinical image',
  className = '',
  style = {},
  width,
  height,
  objectFit = 'contain',
  fallbackText = 'Image could not be loaded',
  onLoad,
  onError,
}) {
  const [status, setStatus] = useState('loading'); // 'loading' | 'loaded' | 'error'
  const [retryNonce, setRetryNonce] = useState(0);
  const imgRef = useRef(null);

  const cleanSrc = normalizeImageUrl(src);

  useEffect(() => {
    if (!cleanSrc) {
      setStatus('error');
    } else if (imgRef.current && imgRef.current.complete && imgRef.current.naturalWidth > 0) {
      setStatus('loaded');
    } else {
      setStatus('loading');
    }
  }, [cleanSrc, retryNonce]);

  const handleImageLoad = (e) => {
    setStatus('loaded');
    if (onLoad) onLoad(e);
  };

  const handleImageError = (e) => {
    setStatus('error');
    if (onError) onError(e);
  };

  const handleRetry = () => {
    setStatus('loading');
    setRetryNonce((prev) => prev + 1);
  };

  const computedSrc = cleanSrc
    ? retryNonce > 0
      ? `${cleanSrc}${cleanSrc.includes('?') ? '&' : '?'}retry=${retryNonce}`
      : cleanSrc
    : '';

  return (
    <div
      className={`secure-image-container ${className}`}
      style={{
        position: 'relative',
        width: width || style.width || '100%',
        height: height || style.height || 'auto',
        minHeight: height || style.height || '140px',
        backgroundColor: 'var(--bg2, rgba(0, 0, 0, 0.04))',
        borderRadius: style.borderRadius || '4px',
        overflow: 'hidden',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      {/* Loading Skeleton */}
      {status === 'loading' && (
        <div
          className="secure-image-skeleton"
          role="status"
          aria-label="Loading image..."
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'linear-gradient(90deg, var(--card) 25%, var(--line) 50%, var(--card) 75%)',
            backgroundSize: '200% 100%',
            animation: 'secureImageShimmer 1.5s infinite',
            zIndex: 1,
          }}
        >
          <span style={{ fontSize: '11px', color: 'var(--mut)', fontWeight: 500 }}>
            Loading image...
          </span>
        </div>
      )}

      {/* Error Fallback with Retry Button */}
      {status === 'error' && (
        <div
          className="secure-image-fallback"
          role="alert"
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '12px',
            textAlign: 'center',
            backgroundColor: 'var(--bg2, rgba(0, 0, 0, 0.05))',
            color: 'var(--mut)',
            zIndex: 2,
          }}
        >
          <span style={{ fontSize: '18px', marginBottom: '4px' }}>⚠️</span>
          <span style={{ fontSize: '12px', fontWeight: 600, color: 'var(--ink)' }}>
            {fallbackText}
          </span>
          <span style={{ fontSize: '10px', marginTop: '2px', color: 'var(--mut)' }}>
            Authentication or connection issue
          </span>
          <button
            type="button"
            className="btn s"
            onClick={handleRetry}
            style={{
              marginTop: '8px',
              padding: '4px 10px',
              fontSize: '11px',
              cursor: 'pointer',
            }}
          >
            Retry
          </button>
        </div>
      )}

      {/* Actual Protected Image */}
      {cleanSrc && status !== 'error' && (
        <img
          ref={imgRef}
          src={computedSrc}
          alt={alt}
          crossOrigin={cleanSrc.startsWith('/') ? 'use-credentials' : 'anonymous'}
          onLoad={handleImageLoad}
          onError={handleImageError}
          style={{
            width: '100%',
            height: '100%',
            objectFit: objectFit || style.objectFit || 'contain',
            display: 'block',
            opacity: status === 'loaded' ? 1 : 0,
            transition: 'opacity 0.2s ease-in-out',
          }}
        />
      )}
    </div>
  );
}

