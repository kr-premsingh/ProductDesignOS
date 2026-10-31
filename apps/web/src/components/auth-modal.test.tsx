import { fireEvent, render, screen } from '@testing-library/react';
import AuthModal from './auth-modal';

jest.mock('@/lib/auth', () => ({ useAuth: () => ({ login: jest.fn(), signup: jest.fn() }) }));

describe('auth methods', () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();

  beforeEach(() => {
    mockFetch.mockReset();
    global.fetch = mockFetch;
  });

  afterAll(() => { global.fetch = originalFetch; });

  it('shows only Google when password auth is disabled', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ enabled: true, password_enabled: false }) });
    render(<AuthModal open onClose={jest.fn()} />);
    expect(await screen.findByRole('button', { name: 'Continue with Google' })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Username')).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('Password')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Login' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Sign up' })).not.toBeInTheDocument();
  });

  it('keeps explicitly enabled local password forms', async () => {
    mockFetch.mockResolvedValue({ ok: true, json: async () => ({ enabled: true, password_enabled: true }) });
    render(<AuthModal open onClose={jest.fn()} />);
    expect(await screen.findByPlaceholderText('Username')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Password')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sign up' }));
    expect(screen.getByPlaceholderText('Email')).toBeInTheDocument();
  });

  it('does not expose password auth if method discovery fails', async () => {
    mockFetch.mockRejectedValue(new Error('Sign-in unavailable'));
    render(<AuthModal open onClose={jest.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Sign-in unavailable');
    expect(screen.queryByPlaceholderText('Password')).not.toBeInTheDocument();
  });
});