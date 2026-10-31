import { fireEvent,render,screen,waitFor } from '@testing-library/react';
import { AdminImageReviews } from './admin-image-reviews';
let mockUser:{id:string;roles:string[]}|null;
jest.mock('@/lib/auth',()=>({useAuth:()=>({user:mockUser,token:'cookie-session'})}));
describe('private image review controls',()=>{
  const originalFetch=global.fetch;
  const mockFetch=jest.fn();
  beforeEach(()=>{mockUser={id:'admin',roles:['admin']};mockFetch.mockReset();global.fetch=mockFetch;});
  afterAll(()=>{global.fetch=originalFetch;});
  it('does not render or fetch for non-admins',()=>{
    mockUser={id:'admin',roles:['user']};
    const {container}=render(<AdminImageReviews profileId="admin"/>);
    expect(container).toBeEmptyDOMElement();expect(mockFetch).not.toHaveBeenCalled();
  });
  it('does not render on another profile',()=>{
    const {container}=render(<AdminImageReviews profileId="someone-else"/>);
    expect(container).toBeEmptyDOMElement();expect(mockFetch).not.toHaveBeenCalled();
  });
  it('sends an explicit admin review decision',async()=>{
    let approved=false;
    mockFetch.mockImplementation(async(_url:string,options?:RequestInit)=>{
      if(options?.method==='PATCH'){approved=true;return{ok:true,status:200,json:async()=>({publication_status:'approved'})};}
      return{ok:true,status:200,json:async()=>({designs:approved?[]:[{id:'image-1',title:'Review sample',asset_url:'/core-api/assets/image-1',owner_username:'creator',reason:'Uncertain screening',requested_visibility:'public'}],total:approved?0:1})};
    });
    render(<AdminImageReviews profileId="admin"/>);
    fireEvent.click(await screen.findByRole('button',{name:'Approve Review sample'}));
    await waitFor(()=>expect(mockFetch).toHaveBeenCalledWith(expect.stringContaining('/admin/image-reviews/image-1'),expect.objectContaining({method:'PATCH',body:JSON.stringify({decision:'approve'})})));
    await waitFor(()=>expect(screen.queryByRole('button',{name:'Approve Review sample'})).not.toBeInTheDocument());
  });
  it('hides the queue after server permission denial',async()=>{
    mockFetch.mockResolvedValue({ok:false,status:401});
    render(<AdminImageReviews profileId="admin"/>);
    await waitFor(()=>expect(mockFetch).toHaveBeenCalled());
    await waitFor(()=>expect(screen.queryByRole('heading',{name:'Image approvals'})).not.toBeInTheDocument());
  });
});