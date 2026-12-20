import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { ACCEPTED_EXTENSIONS } from '../lib/imageValidation';

export function Dropzone({ onFileSelected, disabled = false }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList) => {
    if (disabled || !fileList || fileList.length === 0) return;
    if (fileList.length > 1) {
      onFileSelected(null, 'Select only one image per background removal job.');
      return;
    }
    onFileSelected(fileList[0], null);
  };

  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    handleFiles(e.dataTransfer?.files);
  };

  const onDragOver = (e) => {
    e.preventDefault();
    if (!disabled) setDragging(true);
  };

  const onDragLeave = (e) => {
    e.preventDefault();
    setDragging(false);
  };

  const onKeyDown = (e) => {
    if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
      e.preventDefault();
      inputRef.current?.click();
    }
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-label="Upload one PNG, JPEG, or WebP image"
      aria-disabled={disabled}
      className={`dropzone${dragging ? ' dragging' : ''}`}
      onClick={() => !disabled && inputRef.current?.click()}
      onKeyDown={onKeyDown}
      onDrop={onDrop}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
    >
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS}
        className="sr-only"
        disabled={disabled}
        onChange={(e) => {
          handleFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <div className="dropzone-icon">
        <Upload size={20} aria-hidden="true" />
      </div>
      <div className="dropzone-title">Select one image or drag and drop it here</div>
      <div className="dropzone-meta">
        Static PNG, JPEG, or WebP. Maximum 20 MB and 10 megapixels. SVG and animated images are rejected.
      </div>
    </div>
  );
}
