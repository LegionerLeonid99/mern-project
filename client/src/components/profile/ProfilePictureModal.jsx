
// SPRINT 4 - Profile picture editing modal.
//
// This component:
// - Displays a larger preview of the selected profile picture.
// - Allows users to zoom in and zoom out.
// - Allows users to drag and reposition the picture.
// - Provides a circular crop preview.
// - Supports keyboard and pointer controls.
// - Allows users to reset, apply or cancel their changes.
// - Generates a cropped image using the browser Canvas API.
// - Preserves existing profile picture storage in MongoDB.
// - Supports light mode, dark mode and mobile devices.

import { useEffect, useRef, useState } from 'react'

// SPRINT 4 - Define the preview and saved image sizes.
const PREVIEW_SIZE = 280
const OUTPUT_SIZE = 512

// SPRINT 4 - Restrict values to an allowed range.
function clamp(value, minimum, maximum) {
  return Math.min(Math.max(value, minimum), maximum)
}

function ProfilePictureModal({
  picture,
  onApply,
  onClose,
}) {
  const dialogRef = useRef(null)
  const imageRef = useRef(null)
  const previewRef = useRef(null)
  const dragRef = useRef(null)

  // SPRINT 4 - Store the original image dimensions.
  const [dimensions, setDimensions] = useState(null)

  // Store the current zoom level.
  const [zoom, setZoom] = useState(1)

  // Store the horizontal and vertical image position.
  const [position, setPosition] = useState({
    x: 0,
    y: 0,
  })

  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState('')

  // SPRINT 4 - Open the accessible native dialog.
  // The dialog prevents interaction with the background page
  // and keeps keyboard navigation inside the editor.
  useEffect(() => {
    const dialog = dialogRef.current
    const previousFocus = document.activeElement

    if (dialog && !dialog.open) {
      dialog.showModal()
    }

    return () => {
      if (dialog?.open) {
        dialog.close()
      }

      previousFocus?.focus()
    }
  }, [])

  // SPRINT 4 - Calculate the image scale required to
  // completely fill the square crop area.
  const baseScale = dimensions
    ? Math.max(
        PREVIEW_SIZE / dimensions.width,
        PREVIEW_SIZE / dimensions.height
      )
    : 1

  const imageWidth = dimensions
    ? dimensions.width * baseScale * zoom
    : PREVIEW_SIZE

  const imageHeight = dimensions
    ? dimensions.height * baseScale * zoom
    : PREVIEW_SIZE

  // SPRINT 4 - Prevent the image from being moved outside
  // the crop area and leaving unwanted empty spaces.
  function constrainPosition(nextPosition, nextZoom) {
    if (!dimensions) {
      return { x: 0, y: 0 }
    }

    const width =
      dimensions.width * baseScale * nextZoom

    const height =
      dimensions.height * baseScale * nextZoom

    const maximumX = Math.max(
      0,
      (width - PREVIEW_SIZE) / 2
    )

    const maximumY = Math.max(
      0,
      (height - PREVIEW_SIZE) / 2
    )

    return {
      x: clamp(
        nextPosition.x,
        -maximumX,
        maximumX
      ),
      y: clamp(
        nextPosition.y,
        -maximumY,
        maximumY
      ),
    }
  }

  // SPRINT 4 - Retrieve the dimensions when the image loads.
  const handleImageLoad = (event) => {
    const image = event.currentTarget

    setDimensions({
      width: image.naturalWidth,
      height: image.naturalHeight,
    })

    setError('')
  }

  // SPRINT 4 - Update the zoom level while keeping
  // the image positioned inside the crop area.
  const handleZoom = (value) => {
    const nextZoom = clamp(Number(value), 1, 3)

    setZoom(nextZoom)

    setPosition((previous) =>
      constrainPosition(previous, nextZoom)
    )
  }

  // SPRINT 4 - Start dragging the selected picture.
  const handlePointerDown = (event) => {
    if (!dimensions || event.button !== 0) return

    event.preventDefault()

    const preview = previewRef.current

    if (!preview) return

    const bounds = preview.getBoundingClientRect()

    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originalX: position.x,
      originalY: position.y,
      scaleX: PREVIEW_SIZE / bounds.width,
      scaleY: PREVIEW_SIZE / bounds.height,
    }

    event.currentTarget.setPointerCapture(
      event.pointerId
    )

    setDragging(true)
  }

  // SPRINT 4 - Reposition the picture while dragging.
  // Pointer events support both mouse and touch devices.
  const handlePointerMove = (event) => {
    const drag = dragRef.current

    if (
      !drag ||
      drag.pointerId !== event.pointerId
    ) {
      return
    }

    const nextPosition = {
      x:
        drag.originalX +
        (event.clientX - drag.startX) * drag.scaleX,

      y:
        drag.originalY +
        (event.clientY - drag.startY) * drag.scaleY,
    }

    setPosition(
      constrainPosition(nextPosition, zoom)
    )
  }

  // SPRINT 4 - Stop dragging the profile picture.
  const handlePointerUp = (event) => {
    if (
      dragRef.current?.pointerId !== event.pointerId
    ) {
      return
    }

    dragRef.current = null
    setDragging(false)

    if (
      event.currentTarget.hasPointerCapture(
        event.pointerId
      )
    ) {
      event.currentTarget.releasePointerCapture(
        event.pointerId
      )
    }
  }

  // SPRINT 4 - Support keyboard repositioning.
  // Arrow keys move the image inside the crop area.
  const handlePreviewKeyDown = (event) => {
    const movements = {
      ArrowLeft: { x: -10, y: 0 },
      ArrowRight: { x: 10, y: 0 },
      ArrowUp: { x: 0, y: -10 },
      ArrowDown: { x: 0, y: 10 },
    }

    const movement = movements[event.key]

    if (!movement || !dimensions) return

    event.preventDefault()

    setPosition((previous) =>
      constrainPosition(
        {
          x: previous.x + movement.x,
          y: previous.y + movement.y,
        },
        zoom
      )
    )
  }

  // SPRINT 4 - Restore the original editing position.
  const handleReset = () => {
    setZoom(1)

    setPosition({
      x: 0,
      y: 0,
    })

    setError('')
  }

  // SPRINT 4 - Generate the cropped profile picture.
  // Save a square image so it can be reused in circular
  // avatars throughout the KARDEX website.
  const handleApply = () => {
    const image = imageRef.current

    if (!image || !dimensions) {
      setError('Please wait for the picture to load.')
      return
    }

    try {
      const canvas = document.createElement('canvas')

      canvas.width = OUTPUT_SIZE
      canvas.height = OUTPUT_SIZE

      const context = canvas.getContext('2d')

      if (!context) {
        throw new Error('Unable to create image canvas.')
      }

      // Convert preview coordinates into output coordinates.
      const outputScale =
        OUTPUT_SIZE / PREVIEW_SIZE

      const drawX =
        (
          (PREVIEW_SIZE - imageWidth) / 2 +
          position.x
        ) * outputScale

      const drawY =
        (
          (PREVIEW_SIZE - imageHeight) / 2 +
          position.y
        ) * outputScale

      // Provide a neutral background for transparent images.
      context.fillStyle = '#ffffff'

      context.fillRect(
        0,
        0,
        OUTPUT_SIZE,
        OUTPUT_SIZE
      )

      // Draw the selected image using the current zoom
      // level and position shown in the preview.
      context.imageSmoothingEnabled = true
      context.imageSmoothingQuality = 'high'

      context.drawImage(
        image,
        drawX,
        drawY,
        imageWidth * outputScale,
        imageHeight * outputScale
      )

      // Convert the cropped image to a compressed JPEG.
      // This keeps the image within the existing backend
      // profile picture size restrictions.
      const croppedPicture = canvas.toDataURL(
        'image/jpeg',
        0.9
      )

      if (
        !croppedPicture.startsWith(
          'data:image/jpeg;base64,'
        ) ||
        croppedPicture.length > 2796300
      ) {
        throw new Error('Invalid cropped image.')
      }

      // Return the cropped picture to ProfilePicture.jsx.
      // MyProfile.jsx saves it when Save changes is selected.
      onApply(croppedPicture)
    } catch {
      setError(
        'Unable to crop your picture. Please try again.'
      )
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="myprofile-picture-modal"
      aria-labelledby="profile-picture-editor-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
    >
      {/* SPRINT 4 - Picture editor heading. */}
      <div className="myprofile-editor-heading">
        <div>
          <h2 id="profile-picture-editor-title">
            Edit profile picture
          </h2>

          <p>
            Zoom and reposition your picture to fit
            inside the circle.
          </p>
        </div>

        {/* Close the editor without applying changes. */}
        <button
          type="button"
          className="myprofile-editor-close"
          onClick={onClose}
          aria-label="Close picture editor"
        >
          ×
        </button>
      </div>

      {/* SPRINT 4 - Interactive circular crop preview. */}
      <div
        ref={previewRef}
        className={
          `myprofile-crop-preview${
            dragging ? ' myprofile-crop-dragging' : ''
          }`
        }
        tabIndex={0}
        role="group"
        aria-label="Profile picture crop preview"
        aria-describedby="profile-crop-instructions"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={() => {
          dragRef.current = null
          setDragging(false)
        }}
        onKeyDown={handlePreviewKeyDown}
      >
        <img
          ref={imageRef}
          src={picture}
          alt="Profile picture being edited"
          draggable={false}
          onLoad={handleImageLoad}
          onError={() => {
            setDimensions(null)
            setError('Unable to load the selected picture.')
          }}
          style={{
            width: `${imageWidth / PREVIEW_SIZE * 100}%`,
            height: `${imageHeight / PREVIEW_SIZE * 100}%`,
            left: `${50 + position.x / PREVIEW_SIZE * 100}%`,
            top: `${50 + position.y / PREVIEW_SIZE * 100}%`,
            visibility: dimensions ? 'visible' : 'hidden',
          }}
        />
      </div>

      {/* Explain mouse, touch and keyboard controls. */}
      <p
        id="profile-crop-instructions"
        className="myprofile-editor-help"
      >
        Drag the picture or use the arrow keys to reposition it.
      </p>

      {/* SPRINT 4 - Picture zoom controls. */}
      <div className="myprofile-zoom-section">
        <div className="myprofile-zoom-heading">
          <label htmlFor="profile-picture-zoom">
            Zoom
          </label>

          <span>
            {Math.round(zoom * 100)}%
          </span>
        </div>

        <div className="myprofile-zoom-controls">
          <button
            type="button"
            className="myprofile-zoom-button"
            aria-label="Zoom out"
            disabled={!dimensions || zoom <= 1}
            onClick={() => handleZoom(zoom - 0.1)}
          >
            −
          </button>

          <input
            id="profile-picture-zoom"
            className="myprofile-zoom-slider"
            type="range"
            min="1"
            max="3"
            step="0.01"
            value={zoom}
            disabled={!dimensions}
            aria-valuetext={`${Math.round(zoom * 100)} percent`}
            onChange={(event) =>
              handleZoom(event.target.value)
            }
          />

          <button
            type="button"
            className="myprofile-zoom-button"
            aria-label="Zoom in"
            disabled={!dimensions || zoom >= 3}
            onClick={() => handleZoom(zoom + 0.1)}
          >
            +
          </button>
        </div>
      </div>

      {/* Display image editing errors. */}
      {error && (
        <p
          className="myprofile-error"
          role="alert"
        >
          {error}
        </p>
      )}

      {/* SPRINT 4 - Reset, cancel and apply controls. */}
      <div className="myprofile-editor-actions">
        <button
          type="button"
          className="myprofile-button myprofile-button-secondary"
          onClick={handleReset}
          disabled={!dimensions}
        >
          Reset
        </button>

        <div className="myprofile-editor-action-buttons">
          <button
            type="button"
            className="myprofile-button myprofile-button-secondary"
            onClick={onClose}
          >
            Cancel
          </button>

          <button
            type="button"
            className="myprofile-button myprofile-button-primary"
            onClick={handleApply}
            disabled={!dimensions}
          >
            Apply picture
          </button>
        </div>
      </div>
    </dialog>
  )
}

export default ProfilePictureModal
