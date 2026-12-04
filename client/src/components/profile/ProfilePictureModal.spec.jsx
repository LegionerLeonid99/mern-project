// SPRINT 6 - Test picture editing, zooming, repositioning and cropping.

import {
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProfilePictureModal from './ProfilePictureModal';

const picture = 'data:image/png;base64,original';
const croppedPicture = 'data:image/jpeg;base64,cropped';

let context;
let getContext;
let toDataURL;

beforeEach(() => {
  // Mock canvas operations unavailable in jsdom.
  context = {
    fillStyle: '',
    fillRect: vi.fn(),
    drawImage: vi.fn(),
    imageSmoothingEnabled: false,
    imageSmoothingQuality: '',
  };

  getContext = vi.spyOn(
    HTMLCanvasElement.prototype,
    'getContext'
  ).mockReturnValue(context);

  toDataURL = vi.spyOn(
    HTMLCanvasElement.prototype,
    'toDataURL'
  ).mockReturnValue(croppedPicture);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function setup(overrides = {}) {
  const props = {
    picture,
    onApply: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };

  const user = userEvent.setup();

  const result = render(
    <ProfilePictureModal {...props} />
  );

  const preview = screen.getByRole('group', {
    name: 'Profile picture crop preview',
  });

  const image = screen.getByAltText(
    'Profile picture being edited'
  );

  // Mock the preview dimensions and pointer capture.
  vi.spyOn(
    preview,
    'getBoundingClientRect'
  ).mockReturnValue({
    x: 0,
    y: 0,
    top: 0,
    left: 0,
    right: 280,
    bottom: 280,
    width: 280,
    height: 280,
  });

  Object.defineProperties(preview, {
    setPointerCapture: {
      configurable: true,
      value: vi.fn(),
    },
    hasPointerCapture: {
      configurable: true,
      value: vi.fn(() => true),
    },
    releasePointerCapture: {
      configurable: true,
      value: vi.fn(),
    },
  });

  return {
    ...result,
    user,
    props,
    preview,
    image,
    dialog: screen.getByRole('dialog'),
    slider: screen.getByRole('slider', {
      name: 'Zoom',
    }),
    zoomIn: screen.getByRole('button', {
      name: 'Zoom in',
    }),
    zoomOut: screen.getByRole('button', {
      name: 'Zoom out',
    }),
    reset: screen.getByRole('button', {
      name: 'Reset',
    }),
    apply: screen.getByRole('button', {
      name: 'Apply picture',
    }),
  };
}

// Simulate a successfully loaded image.
function loadImage(fields, width = 560, height = 560) {
  Object.defineProperties(fields.image, {
    naturalWidth: {
      configurable: true,
      value: width,
    },
    naturalHeight: {
      configurable: true,
      value: height,
    },
  });

  fireEvent.load(fields.image);
}

function setZoom(fields, value) {
  fireEvent.change(fields.slider, {
    target: { value: String(value) },
  });
}

// Create pointer events with consistent coordinates.
function pointerEvent(element, type, overrides = {}) {
  const event = new Event(type, {
    bubbles: true,
    cancelable: true,
  });

  const properties = {
    pointerId: 1,
    button: 0,
    clientX: 100,
    clientY: 100,
    ...overrides,
  };

  Object.entries(properties).forEach(([key, value]) => {
    Object.defineProperty(event, key, { value });
  });

  fireEvent(element, event);
}

describe('ProfilePictureModal', () => {
  // Dialog and initial display.

  test('opens the picture editor dialog', () => {
    const fields = setup();

    expect(fields.dialog).toHaveAttribute('open');
  });

  test('provides an accessible dialog name', () => {
    setup();

    expect(
      screen.getByRole('dialog', {
        name: 'Edit profile picture',
      })
    ).toBeInTheDocument();
  });

  test('displays the editor heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Edit profile picture',
      })
    ).toBeInTheDocument();
  });

  test('displays the selected picture', () => {
    const fields = setup();

    expect(fields.image).toHaveAttribute('src', picture);
  });

  test('disables native image dragging', () => {
    const fields = setup();

    expect(fields.image).toHaveAttribute(
      'draggable', 'false'
    );
  });

  test('provides accessible crop instructions', () => {
    const fields = setup();

    expect(fields.preview).toHaveAccessibleDescription(
      'Drag the picture or use the arrow keys to reposition it.'
    );

    expect(fields.preview).toHaveAttribute(
      'tabindex', '0'
    );
  });

  test('starts at 100 percent zoom', () => {
    const fields = setup();

    expect(screen.getByText('100%')).toBeInTheDocument();

    expect(fields.slider).toHaveValue('1');

    expect(fields.slider).toHaveAttribute(
      'aria-valuetext', '100 percent'
    );
  });

  test('disables editing controls before the image loads', () => {
    const fields = setup();

    expect(fields.slider).toBeDisabled();
    expect(fields.zoomIn).toBeDisabled();
    expect(fields.zoomOut).toBeDisabled();
    expect(fields.reset).toBeDisabled();
    expect(fields.apply).toBeDisabled();
  });

  test('hides the preview image before loading', () => {
    const fields = setup();

    expect(fields.image).toHaveStyle({
      visibility: 'hidden',
    });
  });

  // Image loading and scaling.

  test('enables editing controls after the image loads', () => {
    const fields = setup();

    loadImage(fields);

    expect(fields.slider).toBeEnabled();
    expect(fields.zoomIn).toBeEnabled();
    expect(fields.reset).toBeEnabled();
    expect(fields.apply).toBeEnabled();

    expect(fields.zoomOut).toBeDisabled();
  });

  test('displays the image after successful loading', () => {
    const fields = setup();

    loadImage(fields);

    expect(fields.image).toHaveStyle({
      visibility: 'visible',
    });
  });

  test('fits a square image inside the crop area', () => {
    const fields = setup();

    loadImage(fields, 560, 560);

    expect(fields.image).toHaveStyle({
      width: '100%',
      height: '100%',
      left: '50%',
      top: '50%',
    });
  });

  test('scales a landscape image to fill the crop area', () => {
    const fields = setup();

    loadImage(fields, 560, 280);

    expect(fields.image).toHaveStyle({
      width: '200%',
      height: '100%',
    });
  });

  test('scales a portrait image to fill the crop area', () => {
    const fields = setup();

    loadImage(fields, 280, 560);

    expect(fields.image).toHaveStyle({
      width: '100%',
      height: '200%',
    });
  });

  test('displays an error when the image fails to load', () => {
    const fields = setup();

    fireEvent.error(fields.image);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to load the selected picture.'
    );

    expect(fields.apply).toBeDisabled();
  });

  test('clears the loading error when the image loads', () => {
    const fields = setup();

    fireEvent.error(fields.image);

    expect(screen.getByRole('alert')).toBeInTheDocument();

    loadImage(fields);

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();

    expect(fields.apply).toBeEnabled();
  });

  test('disables editing again if the image fails', () => {
    const fields = setup();

    loadImage(fields);
    fireEvent.error(fields.image);

    expect(fields.slider).toBeDisabled();
    expect(fields.apply).toBeDisabled();

    expect(fields.image).toHaveStyle({
      visibility: 'hidden',
    });
  });

  // Zoom controls.

  test('increases the zoom using the zoom in button', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.zoomIn);

    expect(screen.getByText('110%')).toBeInTheDocument();

    expect(fields.zoomOut).toBeEnabled();
  });

  test('decreases the zoom using the zoom out button', async () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    await fields.user.click(fields.zoomOut);

    expect(screen.getByText('190%')).toBeInTheDocument();
  });

  test('changes the zoom using the slider', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    expect(screen.getByText('200%')).toBeInTheDocument();

    expect(fields.slider).toHaveAttribute(
      'aria-valuetext', '200 percent'
    );

    expect(fields.image).toHaveStyle({
      width: '200%',
      height: '200%',
    });
  });

  test('provides the correct slider range and step', () => {
    const fields = setup();

    expect(fields.slider).toHaveAttribute('min', '1');
    expect(fields.slider).toHaveAttribute('max', '3');
    expect(fields.slider).toHaveAttribute('step', '0.01');
  });

  test('prevents zooming below 100 percent', async () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 1.05);

    await fields.user.click(fields.zoomOut);

    expect(screen.getByText('100%')).toBeInTheDocument();

    expect(fields.zoomOut).toBeDisabled();
  });

  test('prevents zooming above 300 percent', async () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2.95);

    await fields.user.click(fields.zoomIn);

    expect(screen.getByText('300%')).toBeInTheDocument();

    expect(fields.zoomIn).toBeDisabled();
  });

  // Keyboard repositioning.

  test.each([
    ['ArrowLeft', 'left', -10],
    ['ArrowRight', 'left', 10],
    ['ArrowUp', 'top', -10],
    ['ArrowDown', 'top', 10],
  ])('repositions the image using %s', (key, axis, movement) => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    fireEvent.keyDown(fields.preview, { key });

    expect(
      parseFloat(fields.image.style[axis])
    ).toBeCloseTo(50 + movement / 280 * 100);
  });

  test('ignores unrelated keyboard input', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    fireEvent.keyDown(fields.preview, {
      key: 'Enter',
    });

    expect(fields.image).toHaveStyle({
      left: '50%',
      top: '50%',
    });
  });

  test('ignores keyboard movement before loading', () => {
    const fields = setup();

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowRight',
    });

    expect(fields.image).toHaveStyle({
      left: '50%',
      top: '50%',
    });
  });

  test('prevents keyboard movement outside the crop area', () => {
    const fields = setup();

    loadImage(fields);

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowRight',
    });

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowDown',
    });

    expect(fields.image).toHaveStyle({
      left: '50%',
      top: '50%',
    });
  });

  test('constrains the image position when zooming out', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowRight',
    });

    expect(
      parseFloat(fields.image.style.left)
    ).toBeGreaterThan(50);

    setZoom(fields, 1);

    expect(fields.image).toHaveStyle({
      left: '50%',
      top: '50%',
    });
  });

  // Pointer repositioning.

  test('starts dragging when the primary pointer is pressed', () => {
    const fields = setup();

    loadImage(fields);

    pointerEvent(fields.preview, 'pointerdown');

    expect(fields.preview).toHaveClass(
      'myprofile-crop-dragging'
    );

    expect(
      fields.preview.setPointerCapture
    ).toHaveBeenCalledWith(1);
  });

  test('ignores dragging before the image loads', () => {
    const fields = setup();

    pointerEvent(fields.preview, 'pointerdown');

    expect(fields.preview).not.toHaveClass(
      'myprofile-crop-dragging'
    );

    expect(
      fields.preview.setPointerCapture
    ).not.toHaveBeenCalled();
  });

  test('ignores non-primary mouse buttons', () => {
    const fields = setup();

    loadImage(fields);

    pointerEvent(fields.preview, 'pointerdown', {
      button: 2,
    });

    expect(fields.preview).not.toHaveClass(
      'myprofile-crop-dragging'
    );
  });

  test('repositions the image while dragging', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    pointerEvent(fields.preview, 'pointerdown');

    pointerEvent(fields.preview, 'pointermove', {
      clientX: 120,
      clientY: 130,
    });

    expect(
      parseFloat(fields.image.style.left)
    ).toBeCloseTo(50 + 20 / 280 * 100);

    expect(
      parseFloat(fields.image.style.top)
    ).toBeCloseTo(50 + 30 / 280 * 100);
  });

  test('ignores pointer movement without an active drag', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    pointerEvent(fields.preview, 'pointermove', {
      clientX: 150,
      clientY: 150,
    });

    expect(fields.image).toHaveStyle({
      left: '50%',
      top: '50%',
    });
  });

  test('ignores movement from a different pointer', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    pointerEvent(fields.preview, 'pointerdown');

    pointerEvent(fields.preview, 'pointermove', {
      pointerId: 2,
      clientX: 150,
      clientY: 150,
    });

    expect(fields.image).toHaveStyle({
      left: '50%',
      top: '50%',
    });
  });

  test('prevents dragging beyond the crop boundaries', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    pointerEvent(fields.preview, 'pointerdown');

    pointerEvent(fields.preview, 'pointermove', {
      clientX: 1000,
      clientY: -1000,
    });

    expect(fields.image).toHaveStyle({
      left: '100%',
      top: '0%',
    });
  });

  test('accounts for a smaller mobile preview when dragging', () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    fields.preview.getBoundingClientRect.mockReturnValue({
      width: 140,
      height: 140,
    });

    pointerEvent(fields.preview, 'pointerdown');

    pointerEvent(fields.preview, 'pointermove', {
      clientX: 110,
      clientY: 115,
    });

    expect(
      parseFloat(fields.image.style.left)
    ).toBeCloseTo(50 + 20 / 280 * 100);

    expect(
      parseFloat(fields.image.style.top)
    ).toBeCloseTo(50 + 30 / 280 * 100);
  });

  test('stops dragging when the pointer is released', () => {
    const fields = setup();

    loadImage(fields);

    pointerEvent(fields.preview, 'pointerdown');
    pointerEvent(fields.preview, 'pointerup');

    expect(fields.preview).not.toHaveClass(
      'myprofile-crop-dragging'
    );

    expect(
      fields.preview.releasePointerCapture
    ).toHaveBeenCalledWith(1);
  });

  test('ignores release events from a different pointer', () => {
    const fields = setup();

    loadImage(fields);

    pointerEvent(fields.preview, 'pointerdown');

    pointerEvent(fields.preview, 'pointerup', {
      pointerId: 2,
    });

    expect(fields.preview).toHaveClass(
      'myprofile-crop-dragging'
    );

    expect(
      fields.preview.releasePointerCapture
    ).not.toHaveBeenCalled();
  });

  test('stops dragging when the pointer is cancelled', () => {
    const fields = setup();

    loadImage(fields);

    pointerEvent(fields.preview, 'pointerdown');
    pointerEvent(fields.preview, 'pointercancel');

    expect(fields.preview).not.toHaveClass(
      'myprofile-crop-dragging'
    );
  });

  test('stops dragging when pointer capture is lost', () => {
    const fields = setup();

    loadImage(fields);

    pointerEvent(fields.preview, 'pointerdown');

    pointerEvent(
      fields.preview,
      'lostpointercapture'
    );

    expect(fields.preview).not.toHaveClass(
      'myprofile-crop-dragging'
    );
  });

  test('handles pointer release without active capture', () => {
    const fields = setup();

    loadImage(fields);

    fields.preview.hasPointerCapture.mockReturnValue(false);

    pointerEvent(fields.preview, 'pointerdown');
    pointerEvent(fields.preview, 'pointerup');

    expect(fields.preview).not.toHaveClass(
      'myprofile-crop-dragging'
    );

    expect(
      fields.preview.releasePointerCapture
    ).not.toHaveBeenCalled();
  });

  // Reset and cancellation.

  test('resets the zoom and image position', async () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowRight',
    });

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowDown',
    });

    await fields.user.click(fields.reset);

    expect(screen.getByText('100%')).toBeInTheDocument();

    expect(fields.image).toHaveStyle({
      width: '100%',
      height: '100%',
      left: '50%',
      top: '50%',
    });
  });

  test('does not apply the picture when resetting', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.reset);

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('clears cropping errors when resetting', async () => {
    const fields = setup();

    loadImage(fields);

    getContext.mockReturnValue(null);

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toBeInTheDocument();

    await fields.user.click(fields.reset);

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();
  });

  test('calls the close handler when cancelling', async () => {
    const fields = setup();

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Cancel',
      })
    );

    expect(fields.props.onClose).toHaveBeenCalledTimes(1);

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('calls the close handler from the close button', async () => {
    const fields = setup();

    await fields.user.click(
      screen.getByRole('button', {
        name: 'Close picture editor',
      })
    );

    expect(fields.props.onClose).toHaveBeenCalledTimes(1);

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('handles the native dialog cancel event', () => {
    const fields = setup();

    const event = new Event('cancel', {
      bubbles: true,
      cancelable: true,
    });

    fireEvent(fields.dialog, event);

    expect(event.defaultPrevented).toBe(true);

    expect(fields.props.onClose).toHaveBeenCalledTimes(1);

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('restores focus when the editor is removed', () => {
    const button = document.createElement('button');

    document.body.appendChild(button);
    button.focus();

    try {
      const fields = setup();

      fields.unmount();

      expect(button).toHaveFocus();
    } finally {
      button.remove();
    }
  });

  // Canvas cropping and image output.

  test('does not crop an image before it loads', async () => {
    const fields = setup();

    await fields.user.click(fields.apply);

    expect(getContext).not.toHaveBeenCalled();

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('creates a 512 by 512 output canvas', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.apply);

    expect(getContext).toHaveBeenCalledWith('2d');

    const canvas = getContext.mock.instances[0];

    expect(canvas.width).toBe(512);
    expect(canvas.height).toBe(512);
  });

  test('provides a white background for transparent images', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.apply);

    expect(context.fillStyle).toBe('#ffffff');

    expect(context.fillRect).toHaveBeenCalledWith(
      0, 0, 512, 512
    );
  });

  test('uses high quality image smoothing', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.apply);

    expect(context.imageSmoothingEnabled).toBe(true);

    expect(context.imageSmoothingQuality).toBe('high');
  });

  test('draws a centred square image correctly', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.apply);

    const [image, x, y, width, height] =
      context.drawImage.mock.calls[0];

    expect(image).toBe(fields.image);
    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(0);
    expect(width).toBeCloseTo(512);
    expect(height).toBeCloseTo(512);
  });

  test('draws a centred landscape image correctly', async () => {
    const fields = setup();

    loadImage(fields, 560, 280);

    await fields.user.click(fields.apply);

    const [, x, y, width, height] =
      context.drawImage.mock.calls[0];

    expect(x).toBeCloseTo(-256);
    expect(y).toBeCloseTo(0);
    expect(width).toBeCloseTo(1024);
    expect(height).toBeCloseTo(512);
  });

  test('draws a centred portrait image correctly', async () => {
    const fields = setup();

    loadImage(fields, 280, 560);

    await fields.user.click(fields.apply);

    const [, x, y, width, height] =
      context.drawImage.mock.calls[0];

    expect(x).toBeCloseTo(0);
    expect(y).toBeCloseTo(-256);
    expect(width).toBeCloseTo(512);
    expect(height).toBeCloseTo(1024);
  });

  test('includes the selected zoom in the cropped output', async () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    await fields.user.click(fields.apply);

    const [, x, y, width, height] =
      context.drawImage.mock.calls[0];

    expect(x).toBeCloseTo(-256);
    expect(y).toBeCloseTo(-256);
    expect(width).toBeCloseTo(1024);
    expect(height).toBeCloseTo(1024);
  });

  test('includes the selected position in the cropped output', async () => {
    const fields = setup();

    loadImage(fields);
    setZoom(fields, 2);

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowRight',
    });

    fireEvent.keyDown(fields.preview, {
      key: 'ArrowDown',
    });

    await fields.user.click(fields.apply);

    const [, x, y] = context.drawImage.mock.calls[0];

    const expectedPosition = (-140 + 10) * (512 / 280);

    expect(x).toBeCloseTo(expectedPosition);
    expect(y).toBeCloseTo(expectedPosition);
  });

  test('exports the cropped image as a compressed JPEG', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.apply);

    expect(toDataURL).toHaveBeenCalledWith(
      'image/jpeg', 0.9
    );
  });

  test('returns the cropped picture to the parent component', async () => {
    const fields = setup();

    loadImage(fields);

    await fields.user.click(fields.apply);

    expect(fields.props.onApply).toHaveBeenCalledTimes(1);

    expect(fields.props.onApply).toHaveBeenCalledWith(
      croppedPicture
    );

    expect(fields.props.onClose).not.toHaveBeenCalled();
  });

  // Cropping errors.

  test('handles an unavailable canvas context', async () => {
    const fields = setup();

    loadImage(fields);

    getContext.mockReturnValue(null);

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to crop your picture. Please try again.'
    );

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('handles a canvas drawing error', async () => {
    const fields = setup();

    loadImage(fields);

    context.drawImage.mockImplementation(() => {
      throw new Error('Drawing failed');
    });

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to crop your picture. Please try again.'
    );

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('handles an image export error', async () => {
    const fields = setup();

    loadImage(fields);

    toDataURL.mockImplementation(() => {
      throw new Error('Export failed');
    });

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to crop your picture. Please try again.'
    );

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('rejects an invalid cropped image format', async () => {
    const fields = setup();

    loadImage(fields);

    toDataURL.mockReturnValue(
      'data:image/png;base64,invalid'
    );

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to crop your picture. Please try again.'
    );

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('rejects an empty cropped image result', async () => {
    const fields = setup();

    loadImage(fields);

    toDataURL.mockReturnValue('data:,');

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to crop your picture. Please try again.'
    );

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('rejects a cropped image exceeding the output limit', async () => {
    const fields = setup();

    loadImage(fields);

    toDataURL.mockReturnValue(
      'data:image/jpeg;base64,' + 'a'.repeat(2796300)
    );

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to crop your picture. Please try again.'
    );

    expect(fields.props.onApply).not.toHaveBeenCalled();
  });

  test('allows retrying after a cropping error', async () => {
    const fields = setup();

    loadImage(fields);

    toDataURL.mockReturnValueOnce('data:,');

    await fields.user.click(fields.apply);

    expect(screen.getByRole('alert')).toBeInTheDocument();

    await fields.user.click(fields.apply);

    expect(fields.props.onApply).toHaveBeenCalledTimes(1);

    expect(fields.props.onApply).toHaveBeenCalledWith(
      croppedPicture
    );
  });
});