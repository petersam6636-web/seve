import { supabase } from "@/lib/supabase-client";

const imageTypes: Record<string, string> = {
  avif: "image/avif",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
};

export async function uploadImage(
  file: File,
  bucket: "user_images" | "customer_images"
) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const contentType = extension ? imageTypes[extension] : undefined;

  if (!contentType || (file.type && file.type !== contentType)) {
    throw new Error("Choose a supported image file.");
  }

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError) throw new Error(authError.message);
  if (!user) throw new Error("Please log in before uploading an image.");

  const filePath = `${user.id}/${crypto.randomUUID()}.${extension}`;
  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(filePath, file, {
      cacheControl: "3600",
      contentType,
      upsert: false,
    });

  if (error) throw new Error(error.message);
  return data;
}
