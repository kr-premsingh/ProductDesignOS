import { act,fireEvent,render,screen } from '@testing-library/react';
import { PwaInstall } from './pwa-install';
import { AppToasts } from './app-toasts';
import { showToast } from '@/lib/toast';
describe('install and toast controls',()=>{
  const originalMatch=window.matchMedia;
  beforeEach(()=>{window.matchMedia=jest.fn().mockReturnValue({matches:false});});
  afterAll(()=>{window.matchMedia=originalMatch;});
  it('offers browser-specific installation guidance when no native prompt is available',()=>{
    render(<PwaInstall/>);fireEvent.click(screen.getByRole('button',{name:'Install Dooniq'}));
    expect(screen.getByRole('status')).toHaveTextContent('browser menu');
  });
  it('invokes a native install prompt and hides after installation',async()=>{
    render(<PwaInstall/>);
    const prompt=jest.fn().mockResolvedValue(undefined);
    const event=Object.assign(new Event('beforeinstallprompt'),{prompt,userChoice:Promise.resolve({outcome:'accepted'})});
    act(()=>window.dispatchEvent(event));
    await act(async()=>fireEvent.click(screen.getByRole('button',{name:'Install Dooniq'})));
    expect(prompt).toHaveBeenCalledTimes(1);
    act(()=>window.dispatchEvent(new Event('appinstalled')));
    expect(screen.queryByRole('button',{name:'Install Dooniq'})).not.toBeInTheDocument();
  });
  it('renders and dismisses a welcome toast',()=>{
    render(<AppToasts/>);act(()=>showToast('50 starter credits, up to 5 generations daily.'));
    expect(screen.getByRole('status')).toHaveTextContent('50 starter credits');
    fireEvent.click(screen.getByRole('button',{name:'Dismiss notification'}));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});