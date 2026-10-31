import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AdminRecommendationControls } from './admin-recommendation-controls';
import { SuggestedPeople } from './suggested-people';

let mockUser: { id: string; roles: string[] } | null;
let mockToken: string | null;
jest.mock('@/lib/auth', () => ({ useAuth: () => ({ user: mockUser, token: mockToken }) }));

describe('recommendation admin profile controls', () => {
  const originalFetch = global.fetch;
  const mockFetch = jest.fn();

  beforeEach(() => {
    mockUser = { id: 'owner', roles: ['admin'] };
    mockToken = 'cookie-session';
    mockFetch.mockReset();
    global.fetch = mockFetch;
  });
  afterAll(() => { global.fetch = originalFetch; });

  it('does not render or fetch for a non-admin owner', () => {
    mockUser = { id: 'owner', roles: ['user'] };
    const { container } = render(<AdminRecommendationControls profileId="owner" />);
    expect(container).toBeEmptyDOMElement();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('does not render or fetch on another profile, even for an admin', () => {
    const { container } = render(<AdminRecommendationControls profileId="someone-else" />);
    expect(container).toBeEmptyDOMElement();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('lets the own-profile admin restore an excluded account', async () => {
    let account = { id: 'varsha-id', username: 'varsha', display_name: 'Varsha TS', verified: true, excluded: true, reason: 'admin_decision' };
    mockFetch.mockImplementation(async (_url: string, options?: RequestInit) => {
      if (options?.method === 'PATCH') {
        account = { ...account, ...JSON.parse(String(options.body)) };
        return { ok: true, status: 200, json: async () => account };
      }
      return { ok: true, status: 200, json: async () => ({ users: [account], total: 1, excluded_count: account.excluded ? 1 : 0 }) };
    });
    render(<AdminRecommendationControls profileId="owner" />);
    const checkbox = await screen.findByRole('checkbox', { name: 'Exclude @varsha' });
    expect(checkbox).toBeChecked();
    fireEvent.click(checkbox);
    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith(
      expect.stringContaining('/admin/recommendation-controls/varsha-id'),
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ excluded: false, reason: 'admin_decision' }) })
    ));
    await waitFor(() => expect(checkbox).not.toBeChecked());
  });

  it('hides the panel when the server denies admin access', async () => {
    mockFetch.mockResolvedValue({ ok: false, status: 401 });
    render(<AdminRecommendationControls profileId="owner" />);
    await waitFor(() => expect(mockFetch).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('heading', { name: 'Recommendation exclusions' })).not.toBeInTheDocument());
  });

  it('refreshes visible suggestions after an admin exclusion', async () => {
    let account = { id: 'varsha-id', username: 'varsha', display_name: 'Varsha TS', verified: true, excluded: false, reason: 'admin_decision', follower_count: 0, design_count: 0 };
    mockFetch.mockImplementation(async (url: string, options?: RequestInit) => {
      if (options?.method === 'PATCH') {
        account = { ...account, ...JSON.parse(String(options.body)) };
        return { ok: true, status: 200, json: async () => account };
      }
      if (url.includes('/users/recommended')) return { ok: true, json: async () => account.excluded ? [] : [account] };
      return { ok: true, status: 200, json: async () => ({ users: [account], total: 1, excluded_count: account.excluded ? 1 : 0 }) };
    });
    render(<><SuggestedPeople /><AdminRecommendationControls profileId="owner" /></>);
    const suggestions = await screen.findByRole('region', { name: 'Creators to follow' });
    expect(await within(suggestions).findByRole('link', { name: 'Varsha TS' })).toBeInTheDocument();
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Exclude @varsha' }));
    await waitFor(() => expect(within(suggestions).queryByRole('link', { name: 'Varsha TS' })).not.toBeInTheDocument());
  });
});