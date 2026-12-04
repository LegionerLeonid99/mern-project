// SPRINT 6 - Test profile picture uploads, validation, editing and removal.

import {
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ProfilePicture from './ProfilePicture';

const existingPicture = 'data:image/png;base64,existing';
const editedPicture = 'data:image/png;base64,edited';

// Mock the editor to test picture management independently.
vi.mock('./ProfilePictureModal', () => ({
  default: ({ picture, onApply, onClose }) => (
    <div role="dialog" aria-label="Profile picture editor">
      <img src={picture} alt="Editing preview" />

      <button
        type="button"
        onClick={() => onApply('data:image/png;base64,edited')}
      >
        Apply picture
      </button>

      <button
        type="button"
        onClick={() => onApply('')}
      >
        Apply empty picture
      </button>

      <button
        type="button"
        onClick={() => onApply(null)}
      >
        Apply invalid picture
      </button>

      <button type="button" onClick={onClose}>
        Cancel editing
      </button>
    </div>
  ),
}));

vi.mock('../ui/VerifiedBadge', () => ({
  default: ({ label }) => (
    <span aria-label={label}>{label}</span>
  ),
}));

function setup(overrides = {}) {
  const props = {
    picture: '',
    name: 'Sarah Ahmed',
    onChange: vi.fn(),
    ...overrides,
  };

  const user = userEvent.setup();

  const result = render(
    <ProfilePicture {...props} />
  );

  const fileInput = result.container.querySelector(
    'input[type="file"]'
  );

  return {
    ...result,
    user,
    props,
    fileInput,
  };
}

function createImage(type = 'image/png', size = 100) {
  return new File(
    [new Uint8Array(size)],
    'profile-image',
    { type }
  );
}

function selectFile(fileInput, file) {
  fireEvent.change(fileInput, {
    target: { files: [file] },
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('ProfilePicture', () => {
  // Profile picture display.

  test('displays the profile picture heading', () => {
    setup();

    expect(
      screen.getByRole('heading', {
        name: 'Profile picture',
      })
    ).toBeInTheDocument();
  });

  test('displays the profile picture description', () => {
    setup();

    expect(
      screen.getByText(
        'Personalise your account with a profile picture.'
      )
    ).toBeInTheDocument();
  });

  test('displays upload picture when no picture exists', () => {
    setup();

    expect(
      screen.getByRole('button', {
        name: 'Upload picture',
      })
    ).toBeInTheDocument();
  });

  test('displays change picture when a picture exists', () => {
    setup({ picture: existingPicture });

    expect(
      screen.getByRole('button', {
        name: 'Change picture',
      })
    ).toBeInTheDocument();
  });

  test('hides the edit button when no picture exists', () => {
    setup();

    expect(
      screen.queryByRole('button', {
        name: 'Edit picture',
      })
    ).not.toBeInTheDocument();
  });

  test('displays the edit button when a picture exists', () => {
    setup({ picture: existingPicture });

    expect(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    ).toBeInTheDocument();
  });

  test('disables removal when no picture exists', () => {
    setup();

    expect(
      screen.getByRole('button', {
        name: 'Remove',
      })
    ).toBeDisabled();
  });

  test('enables removal when a picture exists', () => {
    setup({ picture: existingPicture });

    expect(
      screen.getByRole('button', {
        name: 'Remove',
      })
    ).toBeEnabled();
  });

  test('displays the supported image formats and size limit', () => {
    setup();

    expect(
      screen.getByText(
        'JPG, PNG or WebP. Maximum file size: 2 MB.'
      )
    ).toBeInTheDocument();
  });

  test('displays editing instructions for an existing picture', () => {
    setup({ picture: existingPicture });

    expect(
      screen.getByText(
        /Click your profile picture to zoom, reposition/
      )
    ).toBeInTheDocument();
  });

  test('hides editing instructions when no picture exists', () => {
    setup();

    expect(
      screen.queryByText(
        /Click your profile picture to zoom, reposition/
      )
    ).not.toBeInTheDocument();
  });

  // File selection.

  test('restricts the file selector to supported image formats', () => {
    const { fileInput } = setup();

    expect(fileInput).toHaveAttribute(
      'accept',
      'image/jpeg,image/png,image/webp'
    );

    expect(fileInput).toHaveAttribute('hidden');
  });

  test('opens the file selector from the upload button', async () => {
    const { user, fileInput } = setup();

    const click = vi.spyOn(fileInput, 'click');

    await user.click(
      screen.getByRole('button', {
        name: 'Upload picture',
      })
    );

    expect(click).toHaveBeenCalledTimes(1);
  });

  test('opens the file selector from the empty avatar', async () => {
    const { user, fileInput } = setup();

    const click = vi.spyOn(fileInput, 'click');

    await user.click(
      screen.getByRole('button', {
        name: 'Upload a profile picture',
      })
    );

    expect(click).toHaveBeenCalledTimes(1);
  });

  test('opens the file selector when replacing a picture', async () => {
    const { user, fileInput } = setup({
      picture: existingPicture,
    });

    const click = vi.spyOn(fileInput, 'click');

    await user.click(
      screen.getByRole('button', {
        name: 'Change picture',
      })
    );

    expect(click).toHaveBeenCalledTimes(1);
  });

  test('does nothing when no file is selected', () => {
    const { fileInput, props } = setup();

    fireEvent.change(fileInput, {
      target: { files: [] },
    });

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();

    expect(props.onChange).not.toHaveBeenCalled();
  });

  // Image validation.

  test.each([
    'image/jpeg',
    'image/png',
    'image/webp',
  ])('accepts a supported %s image', async (type) => {
    const { fileInput, props } = setup();

    selectFile(fileInput, createImage(type));

    expect(
      await screen.findByRole('dialog')
    ).toBeInTheDocument();

    expect(
      screen.getByAltText('Editing preview')
    ).toHaveAttribute(
      'src',
      expect.stringContaining(`data:${type};base64,`)
    );

    expect(props.onChange).not.toHaveBeenCalled();
  });

  test.each([
    'image/gif',
    'image/svg+xml',
    'application/pdf',
    'text/plain',
  ])('rejects an unsupported %s file', (type) => {
    const { fileInput, props } = setup();

    selectFile(fileInput, createImage(type));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Please select a JPG, PNG or WebP image.'
    );

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();

    expect(props.onChange).not.toHaveBeenCalled();
  });

  test('rejects an image larger than 2 MB', () => {
    const { fileInput, props } = setup();

    selectFile(
      fileInput,
      createImage('image/png', 2 * 1024 * 1024 + 1)
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Your profile picture must be smaller than 2 MB.'
    );

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();

    expect(props.onChange).not.toHaveBeenCalled();
  });

  test('accepts an image containing exactly 2 MB', async () => {
    const { fileInput } = setup();

    selectFile(
      fileInput,
      createImage('image/png', 2 * 1024 * 1024)
    );

    expect(
      await screen.findByRole('dialog')
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();
  });

  test('clears a previous validation error after a valid upload', async () => {
    const { fileInput } = setup();

    selectFile(fileInput, createImage('image/gif'));

    expect(
      screen.getByRole('alert')
    ).toBeInTheDocument();

    selectFile(fileInput, createImage('image/png'));

    expect(
      await screen.findByRole('dialog')
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();
  });

  // File reading errors.

  test('handles an image reading failure', async () => {
    class FailedFileReader {
      readAsDataURL() {
        this.onerror();
      }
    }

    vi.stubGlobal('FileReader', FailedFileReader);

    const { fileInput, props } = setup();

    selectFile(fileInput, createImage());

    expect(
      await screen.findByRole('alert')
    ).toHaveTextContent(
      'Unable to read the selected image.'
    );

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();

    expect(props.onChange).not.toHaveBeenCalled();
  });

  test('rejects a non-string file reader result', async () => {
    class InvalidFileReader {
      readAsDataURL() {
        this.result = null;
        this.onload();
      }
    }

    vi.stubGlobal('FileReader', InvalidFileReader);

    const { fileInput, props } = setup();

    selectFile(fileInput, createImage());

    expect(
      await screen.findByRole('alert')
    ).toHaveTextContent(
      'Unable to read the selected image.'
    );

    expect(props.onChange).not.toHaveBeenCalled();
  });

  // Picture editing.

  test('opens the editor from the existing profile picture', async () => {
    const { user } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit your profile picture',
      })
    );

    expect(
      screen.getByRole('dialog')
    ).toBeInTheDocument();

    expect(
      screen.getByAltText('Editing preview')
    ).toHaveAttribute('src', existingPicture);
  });

  test('opens the editor from the edit picture button', async () => {
    const { user } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    );

    expect(
      screen.getByRole('dialog')
    ).toBeInTheDocument();
  });

  test('does not replace a picture immediately after uploading', async () => {
    const { fileInput, props } = setup({
      picture: existingPicture,
    });

    selectFile(fileInput, createImage());

    await screen.findByRole('dialog');

    expect(props.onChange).not.toHaveBeenCalled();
  });

  test('applies the edited profile picture', async () => {
    const { user, props } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    );

    await user.click(
      screen.getByRole('button', {
        name: 'Apply picture',
      })
    );

    expect(props.onChange).toHaveBeenCalledTimes(1);

    expect(props.onChange).toHaveBeenCalledWith(
      editedPicture
    );

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();
  });

  test('applies a newly uploaded picture after editing', async () => {
    const { user, fileInput, props } = setup();

    selectFile(fileInput, createImage());

    await screen.findByRole('dialog');

    await user.click(
      screen.getByRole('button', {
        name: 'Apply picture',
      })
    );

    expect(props.onChange).toHaveBeenCalledWith(
      editedPicture
    );

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();
  });

  test('cancels editing without changing the existing picture', async () => {
    const { user, props } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    );

    await user.click(
      screen.getByRole('button', {
        name: 'Cancel editing',
      })
    );

    expect(props.onChange).not.toHaveBeenCalled();

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();
  });

  test('cancels a new upload without applying the picture', async () => {
    const { user, fileInput, props } = setup();

    selectFile(fileInput, createImage());

    await screen.findByRole('dialog');

    await user.click(
      screen.getByRole('button', {
        name: 'Cancel editing',
      })
    );

    expect(props.onChange).not.toHaveBeenCalled();

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();
  });

  test.each([
    'Apply empty picture',
    'Apply invalid picture',
  ])('rejects an invalid editor result: %s', async (buttonName) => {
    const { user, props } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    );

    await user.click(
      screen.getByRole('button', {
        name: buttonName,
      })
    );

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Unable to apply the edited profile picture.'
    );

    expect(props.onChange).not.toHaveBeenCalled();

    expect(
      screen.getByRole('dialog')
    ).toBeInTheDocument();
  });

  test('clears an editor error after applying a valid picture', async () => {
    const { user, props } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    );

    await user.click(
      screen.getByRole('button', {
        name: 'Apply empty picture',
      })
    );

    expect(
      screen.getByRole('alert')
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: 'Apply picture',
      })
    );

    expect(props.onChange).toHaveBeenCalledWith(
      editedPicture
    );

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();
  });

  // Picture removal.

  test('removes the existing profile picture', async () => {
    const { user, props } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Remove',
      })
    );

    expect(props.onChange).toHaveBeenCalledWith('');
  });

  test('clears validation errors when removing a picture', async () => {
    const { user, fileInput } = setup({
      picture: existingPicture,
    });

    selectFile(fileInput, createImage('image/gif'));

    expect(
      screen.getByRole('alert')
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: 'Remove',
      })
    );

    expect(
      screen.queryByRole('alert')
    ).not.toBeInTheDocument();
  });

  test('closes the editor when the existing picture is removed', async () => {
    const { user, props } = setup({
      picture: existingPicture,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Edit picture',
      })
    );

    expect(
      screen.getByRole('dialog')
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', {
        name: 'Remove',
      })
    );

    expect(props.onChange).toHaveBeenCalledWith('');

    expect(
      screen.queryByRole('dialog')
    ).not.toBeInTheDocument();
  });

  test('updates the action buttons after adding a picture', () => {
    const { rerender, props } = setup();

    rerender(
      <ProfilePicture
        {...props}
        picture={existingPicture}
      />
    );

    expect(
      screen.getByRole('button', {
        name: 'Change picture',
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', {
        name: 'Remove',
      })
    ).toBeEnabled();
  });

  test('updates the action buttons after removing a picture', () => {
    const { rerender, props } = setup({
      picture: existingPicture,
    });

    rerender(
      <ProfilePicture
        {...props}
        picture=""
      />
    );

    expect(
      screen.getByRole('button', {
        name: 'Upload picture',
      })
    ).toBeInTheDocument();

    expect(
      screen.getByRole('button', {
        name: 'Remove',
      })
    ).toBeDisabled();

    expect(
      screen.queryByRole('button', {
        name: 'Edit picture',
      })
    ).not.toBeInTheDocument();
  });

  // Email verification badge.

  test('displays the badge for a verified account', () => {
    setup({ verified: true });

    expect(
      screen.getByLabelText(
        'Your email address is verified'
      )
    ).toBeInTheDocument();
  });

  test('hides the badge for an unverified account', () => {
    setup({ verified: false });

    expect(
      screen.queryByLabelText(
        'Your email address is verified'
      )
    ).not.toBeInTheDocument();
  });

  // GitHub profile picture import.

  test('hides GitHub import when it is unavailable', () => {
    setup({
      canImportGithub: false,
      onImportGithub: vi.fn(),
    });

    expect(
      screen.queryByRole('button', {
        name: 'Import from GitHub',
      })
    ).not.toBeInTheDocument();
  });

  test('hides GitHub import without a callback', () => {
    setup({ canImportGithub: true });

    expect(
      screen.queryByRole('button', {
        name: 'Import from GitHub',
      })
    ).not.toBeInTheDocument();
  });

  test('displays GitHub import for a connected account', () => {
    setup({
      canImportGithub: true,
      onImportGithub: vi.fn(),
    });

    expect(
      screen.getByRole('button', {
        name: 'Import from GitHub',
      })
    ).toBeEnabled();
  });

  test('calls the GitHub import handler', async () => {
    const onImportGithub = vi.fn();

    const { user } = setup({
      canImportGithub: true,
      onImportGithub,
    });

    await user.click(
      screen.getByRole('button', {
        name: 'Import from GitHub',
      })
    );

    expect(onImportGithub).toHaveBeenCalledTimes(1);
  });

  test('disables GitHub import while importing', async () => {
    const onImportGithub = vi.fn();

    const { user } = setup({
      canImportGithub: true,
      importingGithub: true,
      onImportGithub,
    });

    const button = screen.getByRole('button', {
      name: /Importing/,
    });

    expect(button).toBeDisabled();

    await user.click(button);

    expect(onImportGithub).not.toHaveBeenCalled();
  });

  test('enables GitHub import after importing finishes', () => {
    const { rerender, props } = setup({
      canImportGithub: true,
      importingGithub: true,
      onImportGithub: vi.fn(),
    });

    rerender(
      <ProfilePicture
        {...props}
        importingGithub={false}
      />
    );

    expect(
      screen.getByRole('button', {
        name: 'Import from GitHub',
      })
    ).toBeEnabled();
  });
});