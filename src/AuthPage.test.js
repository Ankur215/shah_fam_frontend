import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AuthPage from './AuthPage';

function apiResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
  };
}

afterEach(() => {
  jest.resetAllMocks();
});

test('signs in with an email and password', async () => {
  const user = { id: 2, email: 'family@example.com', role: 'user' };
  const onAuthenticated = jest.fn();
  global.fetch = jest.fn().mockResolvedValue(apiResponse({ user }));

  render(<AuthPage onAuthenticated={onAuthenticated} />);
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'family@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'a-secure-family-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(user));
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'family@example.com',
      password: 'a-secure-family-password',
    }),
  });
});

test('creates a super administrator through open signup', async () => {
  const user = { id: 1, email: 'admin@example.com', role: 'super_admin' };
  const onAuthenticated = jest.fn();
  global.fetch = jest.fn().mockResolvedValue(apiResponse({ user }, 201));

  render(<AuthPage onAuthenticated={onAuthenticated} />);
  fireEvent.click(screen.getByRole('button', { name: 'Super-admin sign up' }));
  expect(screen.queryByLabelText('Family name')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Color theme')).not.toBeInTheDocument();
  // The super admin is added to the new family as its first member ("Self").
  fireEvent.change(screen.getByLabelText('Your first name'), {
    target: { value: ' Asha ' },
  });
  fireEvent.change(screen.getByLabelText(/Last name/), {
    target: { value: 'Patel' },
  });
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'admin@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'a-secure-admin-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Create super admin' }));

  await waitFor(() => expect(onAuthenticated).toHaveBeenCalledWith(user));
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/admin-signup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'admin@example.com',
      password: 'a-secure-admin-password',
      firstName: 'Asha',
      lastName: 'Patel',
    }),
  });
});

test('opens super-admin signup with blank email and password fields', () => {
  render(<AuthPage onAuthenticated={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'family@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'an-existing-account-password' },
  });

  fireEvent.click(screen.getByRole('button', { name: 'Super-admin sign up' }));

  expect(screen.getByLabelText('Email address')).toHaveValue('');
  expect(screen.getByLabelText('Password')).toHaveValue('');
  expect(screen.queryByLabelText('Family name')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Color theme')).not.toBeInTheDocument();
});

test('shows invalid credentials errors', async () => {
  global.fetch = jest.fn().mockResolvedValue(
    apiResponse({ error: 'Invalid email or password.' }, 401)
  );

  render(<AuthPage onAuthenticated={jest.fn()} />);
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'family@example.com' },
  });
  fireEvent.change(screen.getByLabelText('Password'), {
    target: { value: 'incorrect-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Invalid email or password.'
  );
});

test('requests a password reset without revealing account details', async () => {
  global.fetch = jest.fn().mockResolvedValue(
    apiResponse({
      message: 'If an account exists for that email, a password reset link will be sent.',
    }, 202)
  );

  render(<AuthPage onAuthenticated={jest.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Forgot password?' }));
  fireEvent.change(screen.getByLabelText('Email address'), {
    target: { value: 'family@example.com' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));

  expect(await screen.findByRole('status')).toHaveTextContent(
    'If an account exists'
  );
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'family@example.com' }),
  });
});

test('resets the password using the token from the email link', async () => {
  window.history.pushState({}, '', '/?reset_token=single-use-token');
  global.fetch = jest.fn().mockResolvedValue(
    apiResponse({ message: 'Your password has been reset. You can now sign in.' })
  );

  render(<AuthPage onAuthenticated={jest.fn()} />);
  expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('New password'), {
    target: { value: 'a-new-secure-password' },
  });
  fireEvent.change(screen.getByLabelText('Confirm new password'), {
    target: { value: 'a-new-secure-password' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Reset password' }));

  expect(await screen.findByRole('status')).toHaveTextContent(
    'Your password has been reset'
  );
  expect(global.fetch).toHaveBeenCalledWith('/api/auth/reset-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      token: 'single-use-token',
      password: 'a-new-secure-password',
    }),
  });
  expect(window.location.search).toBe('');
});
