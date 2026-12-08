import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase-server";

const userIdPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isOwnerIdRequest(value: unknown): value is { ownerId: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "ownerId" in value &&
    typeof value.ownerId === "string" &&
    userIdPattern.test(value.ownerId)
  );
}

export async function POST(request: Request) {
  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ status: "invalid" }, { status: 400 });
  }

  if (!isOwnerIdRequest(body)) {
    return NextResponse.json({ status: "invalid" }, { status: 400 });
  }

  const ownerUserId = body.ownerId.toLowerCase();
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ status: "unauthorized" }, { status: 401 });
  }

  const authenticatedUserId = user.id;

  if (authenticatedUserId === ownerUserId) {
    return NextResponse.json({ status: "self" });
  }

  const { data: existingLinks, error: lookupError } = await supabase
    .from("links")
    .select("id")
    .eq("user_id", ownerUserId)
    .eq("link_user_id", authenticatedUserId)
    .limit(1);

  if (lookupError) {
    console.warn(
      "Could not check for an existing member link; trying the insert:",
      lookupError
    );
  }

  if (!lookupError && existingLinks?.length) {
    return NextResponse.json({ status: "already-linked" });
  }

  const { error: insertError } = await supabase.from("links").insert({
    user_id: ownerUserId,
    link_user_id: authenticatedUserId,
  });

  if (insertError) {
    if (insertError.code === "23505") {
      return NextResponse.json({ status: "already-linked" });
    }

    console.error("Failed to create the member link:", insertError);
    return NextResponse.json(
      {
        status: "error",
        ids: {
          user_id: ownerUserId,
          link_user_id: authenticatedUserId,
        },
        errors: [
          ...(lookupError
            ? [
                {
                  operation: "check existing link",
                  code: lookupError.code,
                  message: lookupError.message,
                  hint: lookupError.hint,
                },
              ]
            : []),
          {
            operation: "insert link",
            code: insertError.code,
            message: insertError.message,
            hint: insertError.hint,
          },
        ],
      },
      { status: 500 }
    );
  }

  return NextResponse.json({ status: "linked" });
}
