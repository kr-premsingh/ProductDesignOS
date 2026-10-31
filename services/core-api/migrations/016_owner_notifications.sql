ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check
  CHECK (kind IN ('new_follower','new_design','design_generated','design_published'));
CREATE UNIQUE INDEX IF NOT EXISTS notifications_owner_event_idx ON notifications(recipient_id,kind,target_id)
  WHERE kind IN ('design_generated','design_published');