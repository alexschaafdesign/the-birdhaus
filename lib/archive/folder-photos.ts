import { unstable_cache } from 'next/cache';
import { getPhotosFromFolder } from '@/lib/cloudinary';
import type { Photo } from './types';

// A few nights keep their photos in a Cloudinary folder instead of on the show.
// The archive index lists many nights per view and Cloudinary's search API is
// rate limited, so a folder's list is cached for an hour (empty ones too).
const cachedFolder = unstable_cache(getPhotosFromFolder, ['archive-folder-photos'], { revalidate: 3600 });

export async function folderPhotos(folder: string): Promise<Photo[]> {
  const photos = await cachedFolder(folder);
  // The show's poster can sit in the same folder. Posters are PNGs; camera
  // files never are.
  return photos.filter((p) => p.format !== 'png').map((p) => ({ url: p.url }));
}
