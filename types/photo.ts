export type PhotoListItem = {
  id: string;
  image_url: string;
  thumbnail_url?: string;
  guest_name: string | null;
  created_at: string;
  like_count: number;
};
