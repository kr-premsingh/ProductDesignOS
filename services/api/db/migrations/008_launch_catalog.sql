-- Expanded launch catalog: real categories + 36 seeded designs with category-matched
-- photography (mirrors apps/web/src/lib/artwork.ts photo pools).

INSERT INTO categories (id, slug, name, accent_color, allowed_fulfillment_types) VALUES
  ('cat_posters', 'posters', 'Posters & Wall Art', '#00E5FF', ARRAY['digital','physical']),
  ('cat_ui', 'ui', 'UI & App Design', '#7FB4FF', ARRAY['digital']),
  ('cat_merch', 'merch', 'Merch & Apparel', '#FF4DA6', ARRAY['digital','physical']),
  ('cat_interiors', 'interiors', 'Interiors & Spaces', '#7FA37A', ARRAY['digital','physical']),
  ('cat_social', 'social', 'Social & Content', '#B6F36A', ARRAY['digital']),
  ('cat_print', 'print', 'Print & Stationery', '#E8B23A', ARRAY['digital','physical']),
  ('cat_rides', 'rides', 'Rides & Wraps', '#FF8A4C', ARRAY['digital','physical']),
  ('cat_ads', 'ads', 'Ads & Campaigns', '#C9A7FF', ARRAY['digital'])
ON CONFLICT (id) DO NOTHING;

INSERT INTO designs (id, category_id, source_type, title, asset_url, prompt, visibility, tags) VALUES
  -- Posters (pool: poster walls, gallery prints)
  ('seed_poster_1', 'cat_posters', 'ai_generated', 'Solar Fade Poster', 'https://images.unsplash.com/photo-1541961017774-22349e4a1262?auto=format&fit=crop&w=900&h=1200&q=80', 'warm gradient exhibition poster', 'public', ARRAY['poster','gradient','warm']),
  ('seed_poster_2', 'cat_posters', 'ai_generated', 'Riso Coast Print', 'https://images.unsplash.com/photo-1549289524-06cf8837ace5?auto=format&fit=crop&w=900&h=1200&q=80', 'grainy risograph coastal print', 'public', ARRAY['poster','riso','coastal']),
  ('seed_poster_3', 'cat_posters', 'upload', 'Neon District Poster', 'https://images.unsplash.com/photo-1554907984-15263bfd63bd?auto=format&fit=crop&w=900&h=1200&q=80', 'neon city night poster', 'public', ARRAY['poster','neon','city']),
  ('seed_poster_4', 'cat_posters', 'ai_generated', 'Monochrome Grid Study', 'https://images.unsplash.com/photo-1579783902614-a3fb3927b6a5?auto=format&fit=crop&w=900&h=1200&q=80', 'minimal grid composition print', 'public', ARRAY['poster','minimal','grid']),
  ('seed_poster_5', 'cat_posters', 'upload', 'Gallery Wall Set', 'https://images.unsplash.com/photo-1578301978693-85fa9c0320b9?auto=format&fit=crop&w=900&h=1200&q=80', 'curated three-print wall set', 'public', ARRAY['poster','wall-art','set']),

  -- UI & App Design
  ('seed_ui_1', 'cat_ui', 'ai_generated', 'Glass Console UI', 'https://images.unsplash.com/photo-1551288049-bebda4e38f71?auto=format&fit=crop&w=900&h=1200&q=80', 'glass analytics dashboard', 'public', ARRAY['ui','dashboard','glass']),
  ('seed_ui_2', 'cat_ui', 'upload', 'Creator Analytics Kit', 'https://images.unsplash.com/photo-1547658719-da2b51169166?auto=format&fit=crop&w=900&h=1200&q=80', 'creator stats web app', 'public', ARRAY['ui','analytics','creator']),
  ('seed_ui_3', 'cat_ui', 'ai_generated', 'Flow Banking App', 'https://images.unsplash.com/photo-1559028012-481c04fa702d?auto=format&fit=crop&w=900&h=1200&q=80', 'mobile banking interface', 'public', ARRAY['ui','mobile','fintech']),
  ('seed_ui_4', 'cat_ui', 'upload', 'Studio Dashboard UI', 'https://images.unsplash.com/photo-1581291518857-4e27b48ff24e?auto=format&fit=crop&w=900&h=1200&q=80', 'design studio management ui', 'public', ARRAY['ui','studio','tool']),
  ('seed_ui_5', 'cat_ui', 'ai_generated', 'Orbit Design System', 'https://images.unsplash.com/photo-1526498460520-4c246339dccb?auto=format&fit=crop&w=900&h=1200&q=80', 'component library screens', 'public', ARRAY['ui','design-system']),

  -- Merch & Apparel
  ('seed_merch_1', 'cat_merch', 'upload', 'Chromatic Event Tee', 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&w=900&h=1200&q=80', 'chromatic print on white tee', 'public', ARRAY['merch','tee','print']),
  ('seed_merch_2', 'cat_merch', 'ai_generated', 'Heavyweight Logo Hoodie', 'https://images.unsplash.com/photo-1503341504253-dff4815485f1?auto=format&fit=crop&w=900&h=1200&q=80', 'minimal logo hoodie graphic', 'public', ARRAY['merch','hoodie','logo']),
  ('seed_merch_3', 'cat_merch', 'upload', 'Tour Date Longsleeve', 'https://images.unsplash.com/photo-1576566588028-4147f3842f27?auto=format&fit=crop&w=900&h=1200&q=80', 'tour dates sleeve print', 'public', ARRAY['merch','longsleeve','music']),
  ('seed_merch_4', 'cat_merch', 'ai_generated', 'Minimal Mark Cap', 'https://images.unsplash.com/photo-1618354691373-d851c5c3a990?auto=format&fit=crop&w=900&h=1200&q=80', 'embroidered mark cap', 'public', ARRAY['merch','cap','embroidered']),
  ('seed_merch_5', 'cat_merch', 'upload', 'Studio Crewneck', 'https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?auto=format&fit=crop&w=900&h=1200&q=80', 'tonal crewneck graphic', 'public', ARRAY['merch','crewneck']),

  -- Interiors & Spaces
  ('seed_interior_1', 'cat_interiors', 'upload', 'Modular Studio Wall', 'https://images.unsplash.com/photo-1586023492125-27b2c045efd7?auto=format&fit=crop&w=900&h=1200&q=80', 'modular shelving studio wall', 'public', ARRAY['interiors','studio','modular']),
  ('seed_interior_2', 'cat_interiors', 'ai_generated', 'Japandi Reading Nook', 'https://images.unsplash.com/photo-1567016432779-094069958ea5?auto=format&fit=crop&w=900&h=1200&q=80', 'japandi corner with lamp', 'public', ARRAY['interiors','japandi','calm']),
  ('seed_interior_3', 'cat_interiors', 'upload', 'Warm Minimal Lounge', 'https://images.unsplash.com/photo-1554995207-c18c203602cb?auto=format&fit=crop&w=900&h=1200&q=80', 'warm minimal living room', 'public', ARRAY['interiors','lounge','warm']),
  ('seed_interior_4', 'cat_interiors', 'ai_generated', 'Concrete & Oak Desk', 'https://images.unsplash.com/photo-1616486338812-3dadae4b4ace?auto=format&fit=crop&w=900&h=1200&q=80', 'concrete oak workspace', 'public', ARRAY['interiors','workspace','desk']),
  ('seed_interior_5', 'cat_interiors', 'upload', 'Sage Kitchen Set', 'https://images.unsplash.com/photo-1615873968403-89e068629265?auto=format&fit=crop&w=900&h=1200&q=80', 'sage green kitchen styling', 'public', ARRAY['interiors','kitchen']),

  -- Social & Content
  ('seed_social_1', 'cat_social', 'ai_generated', 'Editorial Creator Kit', 'https://images.unsplash.com/photo-1611162617213-7d7a39e9b1d7?auto=format&fit=crop&w=900&h=1200&q=80', 'editorial social template pack', 'public', ARRAY['social','editorial','templates']),
  ('seed_social_2', 'cat_social', 'upload', 'Launch Week Carousel', 'https://images.unsplash.com/photo-1611926653458-09294b3142bf?auto=format&fit=crop&w=900&h=1200&q=80', 'product launch carousel', 'public', ARRAY['social','carousel','launch']),
  ('seed_social_3', 'cat_social', 'ai_generated', 'Reel Cover Pack', 'https://images.unsplash.com/photo-1563986768609-322da13575f3?auto=format&fit=crop&w=900&h=1200&q=80', 'reel cover designs', 'public', ARRAY['social','reels','covers']),
  ('seed_social_4', 'cat_social', 'upload', 'Quote Card System', 'https://images.unsplash.com/photo-1611162616475-46b635cb6868?auto=format&fit=crop&w=900&h=1200&q=80', 'typographic quote cards', 'public', ARRAY['social','quotes','typography']),
  ('seed_social_5', 'cat_social', 'ai_generated', 'Drop Announcement Set', 'https://images.unsplash.com/photo-1574717024653-61fd2cf4d44d?auto=format&fit=crop&w=900&h=1200&q=80', 'drop teaser and announcement set', 'public', ARRAY['social','drop','announcement']),

  -- Print & Stationery
  ('seed_print_1', 'cat_print', 'upload', 'Neo Editorial Zine', 'https://images.unsplash.com/photo-1603484477859-abe6a73f9366?auto=format&fit=crop&w=900&h=1200&q=80', 'editorial zine spreads', 'public', ARRAY['print','zine','editorial']),
  ('seed_print_2', 'cat_print', 'ai_generated', 'Wedding Suite No. 4', 'https://images.unsplash.com/photo-1586075010923-2dd4570fb338?auto=format&fit=crop&w=900&h=1200&q=80', 'elegant wedding invitation suite', 'public', ARRAY['print','wedding','invitation']),
  ('seed_print_3', 'cat_print', 'upload', 'Foil Business Cards', 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?auto=format&fit=crop&w=900&h=1200&q=80', 'gold foil business cards', 'public', ARRAY['print','cards','foil']),
  ('seed_print_4', 'cat_print', 'ai_generated', 'Exhibition Catalogue', 'https://images.unsplash.com/photo-1589998059171-988d887df646?auto=format&fit=crop&w=900&h=1200&q=80', 'museum exhibition catalogue', 'public', ARRAY['print','catalogue','exhibition']),
  ('seed_print_5', 'cat_print', 'upload', 'Letterpress Invite Set', 'https://images.unsplash.com/photo-1544441893-675973e31985?auto=format&fit=crop&w=900&h=1200&q=80', 'letterpress invitation set', 'public', ARRAY['print','letterpress']),

  -- Rides & Wraps
  ('seed_rides_1', 'cat_rides', 'upload', 'Matte Wrap Concept', 'https://images.unsplash.com/photo-1552519507-da3b142c6e3d?auto=format&fit=crop&w=900&h=1200&q=80', 'matte black car wrap', 'public', ARRAY['rides','car','wrap']),
  ('seed_rides_2', 'cat_rides', 'ai_generated', 'Track Livery Study', 'https://images.unsplash.com/photo-1583121274602-3e2820c69888?auto=format&fit=crop&w=900&h=1200&q=80', 'racing livery concept', 'public', ARRAY['rides','livery','racing']),
  ('seed_rides_3', 'cat_rides', 'upload', 'Cafe Racer Tank', 'https://images.unsplash.com/photo-1558981403-c5f9899a28bc?auto=format&fit=crop&w=900&h=1200&q=80', 'cafe racer tank art', 'public', ARRAY['rides','bike','custom']),
  ('seed_rides_4', 'cat_rides', 'ai_generated', 'Retro Rally Decals', 'https://images.unsplash.com/photo-1568605117036-5fe5e7bab0b7?auto=format&fit=crop&w=900&h=1200&q=80', 'retro rally decal pack', 'public', ARRAY['rides','decals','retro']),

  -- Ads & Campaigns
  ('seed_ads_1', 'cat_ads', 'ai_generated', 'Bold Type Billboard', 'https://images.unsplash.com/photo-1561070791-2526d30994b5?auto=format&fit=crop&w=900&h=1200&q=80', 'oversized type billboard', 'public', ARRAY['ads','billboard','type']),
  ('seed_ads_2', 'cat_ads', 'upload', 'Product Hero Banner', 'https://images.unsplash.com/photo-1542744094-24638eff58bb?auto=format&fit=crop&w=900&h=1200&q=80', 'product hero web banner', 'public', ARRAY['ads','banner','hero']),
  ('seed_ads_3', 'cat_ads', 'ai_generated', 'Launch Campaign Set', 'https://images.unsplash.com/photo-1557804506-669a67965ba0?auto=format&fit=crop&w=900&h=1200&q=80', 'multi-format launch campaign', 'public', ARRAY['ads','campaign','launch']),
  ('seed_ads_4', 'cat_ads', 'upload', 'Story Ad Series', 'https://images.unsplash.com/photo-1533750349088-cd871a92f312?auto=format&fit=crop&w=900&h=1200&q=80', 'vertical story ad series', 'public', ARRAY['ads','stories','vertical'])
ON CONFLICT (id) DO NOTHING;
