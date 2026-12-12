import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, ImagePlus, Move, RotateCcw, Trash2, Upload, ZoomIn, ZoomOut } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { AlertBanner, Modal } from './WorkspaceUI';

const ALLOWED_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const MAX_BYTES = 5 * 1024 * 1024;
const CROP_VIEWPORT = 260;

export function ProfilePhotoModal({ open, onClose, currentPhotoUrl, onUpdated }) {
  const fileInputRef = useRef(null);
  const [imageEl, setImageEl] = useState(null);
  const [previewSrc, setPreviewSrc] = useState('');
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ x: 0, y: 0, ox: 0, oy: 0 });

  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) {
      setError('');
      setImageEl(null);
      if (previewSrc) URL.revokeObjectURL(previewSrc);
      setPreviewSrc('');
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    }
  }, [open]);

  const handleFileSelect = (file) => {
    if (!file) return;
    setError('');
    if (!ALLOWED_TYPES.includes(file.type.toLowerCase())) {
      setError('Unsupported format. Please select a JPG, PNG, or WEBP image.');
      return;
    }
    if (file.size > MAX_BYTES) {
      setError('Image must be 5 MB or smaller.');
      return;
    }

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (previewSrc) URL.revokeObjectURL(previewSrc);
      setPreviewSrc(url);
      setImageEl(img);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError('Could not read the selected image file.');
    };
    img.src = url;
  };

  const getCoverScale = useCallback((img) => {
    if (!img) return 1;
    return Math.max(CROP_VIEWPORT / img.naturalWidth, CROP_VIEWPORT / img.naturalHeight);
  }, []);

  const clampOffset = useCallback(
    (nextX, nextY, nextZoom = zoom) => {
      if (!imageEl) return { x: 0, y: 0 };
      const baseScale = getCoverScale(imageEl) * nextZoom;
      const drawnW = imageEl.naturalWidth * baseScale;
      const drawnH = imageEl.naturalHeight * baseScale;
      const maxX = Math.max(0, (drawnW - CROP_VIEWPORT) / 2);
      const maxY = Math.max(0, (drawnH - CROP_VIEWPORT) / 2);
      return {
        x: Math.max(-maxX, Math.min(maxX, nextX)),
        y: Math.max(-maxY, Math.min(maxY, nextY)),
      };
    },
    [getCoverScale, imageEl, zoom]
  );

  const handlePointerDown = (e) => {
    if (!imageEl) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  };

  const handlePointerMove = (e) => {
    if (!dragging || !imageEl) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setOffset(clampOffset(dragStartRef.current.ox + dx, dragStartRef.current.oy + dy));
  };

  const handlePointerUp = () => {
    setDragging(false);
  };

  const handleZoomChange = (nextZoom) => {
    setZoom(nextZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, nextZoom));
  };

  const handleSave = async () => {
    if (!imageEl) return;
    setSaving(true);
    setError('');
    try {
      const OUTPUT_SIZE = 512;
      const canvas = document.createElement('canvas');
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Could not initialize image cropper.');

      const ratio = OUTPUT_SIZE / CROP_VIEWPORT;
      const scale = getCoverScale(imageEl) * zoom * ratio;
      const drawW = imageEl.naturalWidth * scale;
      const drawH = imageEl.naturalHeight * scale;
      const dx = (OUTPUT_SIZE - drawW) / 2 + offset.x * ratio;
      const dy = (OUTPUT_SIZE - drawH) / 2 + offset.y * ratio;

      ctx.fillStyle = '#0E0F16';
      ctx.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);
      ctx.drawImage(imageEl, dx, dy, drawW, drawH);

      const blob = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/webp', 0.92)
      );
      const finalBlob =
        blob ||
        (await new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/png')));
      if (!finalBlob) throw new Error('Failed to export cropped image.');

      const ext = finalBlob.type === 'image/webp' ? 'webp' : 'png';
      const fd = new FormData();
      fd.append('file', finalBlob, `avatar.${ext}`);

      const updatedProfile = await apiRequest('/profile/me/photo', {
        method: 'POST',
        body: fd,
      });
      onUpdated?.(updatedProfile);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not upload profile photograph.');
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    setRemoving(true);
    setError('');
    try {
      const updatedProfile = await apiRequest('/profile/me/photo', {
        method: 'DELETE',
      });
      onUpdated?.(updatedProfile);
      onClose();
    } catch (err) {
      setError(err.message || 'Could not remove photograph.');
    } finally {
      setRemoving(false);
    }
  };

  const baseScale = getCoverScale(imageEl);
  const displayW = imageEl ? imageEl.naturalWidth * baseScale * zoom : 0;
  const displayH = imageEl ? imageEl.naturalHeight * baseScale * zoom : 0;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Profile Photograph"
      subtitle="Upload a JPG, PNG, or WEBP image (max 5 MB), then crop and reposition."
    >
      <div style={{ display: 'grid', gap: '1rem' }}>
        <AlertBanner tone="error" message={error} />

        <input
          ref={fileInputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            handleFileSelect(f);
          }}
        />

        {!imageEl ? (
          <div
            className="hv-photo-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              handleFileSelect(e.dataTransfer.files?.[0]);
            }}
          >
            <div className="hv-photo-dropzone-icon">
              <Camera size={22} />
            </div>
            <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>
              {currentPhotoUrl ? 'Replace your profile photograph' : 'Select a profile photograph'}
            </div>
            <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: 320 }}>
              Drag and drop an image here, or choose a file from your device. Supported formats: JPG, PNG, WEBP up to 5 MB.
            </p>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', justifyContent: 'center', marginTop: '0.35rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={14} />
                <span>Choose Image</span>
              </button>
              {currentPhotoUrl && (
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  disabled={removing}
                  onClick={handleRemove}
                >
                  <Trash2 size={14} />
                  <span>{removing ? 'Removing...' : 'Remove Current Photo'}</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: 'grid', gap: '0.9rem', justifyItems: 'center' }}>
            <div
              className="hv-crop-stage"
              style={{ width: CROP_VIEWPORT, height: CROP_VIEWPORT }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <img
                src={previewSrc}
                alt="Crop preview"
                draggable={false}
                style={{
                  position: 'absolute',
                  left: '50%',
                  top: '50%',
                  width: displayW,
                  height: displayH,
                  maxWidth: 'none',
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  pointerEvents: 'none',
                  userSelect: 'none',
                }}
              />
              <div className="hv-crop-ring" aria-hidden="true" />
            </div>

            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
              <Move size={13} />
              <span>Drag image to reposition · Use slider to zoom</span>
            </div>

            <div style={{ width: '100%', maxWidth: 300, display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <ZoomOut size={14} color="var(--text-muted)" />
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                aria-label="Zoom photograph"
                onChange={(e) => handleZoomChange(Number(e.target.value))}
                style={{ flex: 1, accentColor: 'var(--brand-primary)' }}
              />
              <ZoomIn size={14} color="var(--text-muted)" />
              <button
                type="button"
                className="ws-icon-btn ws-icon-btn--ghost"
                title="Reset crop"
                onClick={() => {
                  setZoom(1);
                  setOffset({ x: 0, y: 0 });
                }}
              >
                <RotateCcw size={13} />
              </button>
            </div>

            <div style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', paddingTop: '0.5rem', borderTop: '1px solid var(--border-subtle)' }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={14} />
                <span>Choose Different</span>
              </button>

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={saving}
                  onClick={handleSave}
                >
                  <Upload size={14} />
                  <span>{saving ? 'Saving...' : 'Save Photo'}</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
