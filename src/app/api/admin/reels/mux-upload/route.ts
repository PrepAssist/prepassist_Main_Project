import Mux from "@mux/mux-node";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  try {
    const { filename, title, contentType } = await req.json();

    if (!filename || !contentType) {
      return NextResponse.json(
        { error: "Filename and contentType are required" },
        { status: 400 }
      );
    }

    const tokenId = process.env.MUX_TOKEN_ID;
    const tokenSecret = process.env.MUX_TOKEN_SECRET;

    if (!tokenId || !tokenSecret) {
      return NextResponse.json(
        { error: "Mux API credentials are not configured" },
        { status: 500 }
      );
    }

    const muxClient = new Mux({
      tokenId: tokenId,
      tokenSecret: tokenSecret,
    });

    const assetTitle = title && title.trim() ? title.trim() : filename;

    const upload = await muxClient.video.uploads.create({
      new_asset_settings: {
        playback_policy: ["public"],
        passthrough: assetTitle,
        meta: {
          title: assetTitle,
        },
      },
      cors_origin: "*",
    });

    return NextResponse.json({
      uploadUrl: upload.url,
      uploadId: upload.id,
    });
  } catch (error) {
    console.error("Error generating Mux upload URL:", error);
    return NextResponse.json(
      { error: "Failed to generate Mux upload URL", details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const uploadId = searchParams.get("uploadId");

  if (!uploadId) {
    return NextResponse.json({ error: "Missing uploadId" }, { status: 400 });
  }

  try {
    const muxClient = new Mux({
      tokenId: process.env.MUX_TOKEN_ID!,
      tokenSecret: process.env.MUX_TOKEN_SECRET!,
    });

    const upload = await muxClient.video.uploads.retrieve(uploadId);
    
    if (upload.status === "errored") {
      return NextResponse.json({ 
        status: "errored", 
        error: upload.error?.message || "Mux upload failed" 
      }, { status: 400 });
    }

    if (upload.status === "asset_created" && upload.asset_id) {
      const asset = await muxClient.video.assets.retrieve(upload.asset_id);
      
      if (asset.status === "errored") {
        return NextResponse.json({ 
          status: "errored", 
          error: asset.errors?.messages?.join(", ") || "Mux failed to process video asset" 
        }, { status: 400 });
      }

      if (asset.status === "ready") {
        const playbackId = asset.playback_ids?.[0]?.id;
        if (playbackId) {
          return NextResponse.json({ 
            status: "ready", 
            playbackId, 
            assetId: upload.asset_id 
          });
        }
      }

      return NextResponse.json({ 
        status: "preparing", 
        assetStatus: asset.status 
      });
    }

    return NextResponse.json({ status: upload.status || "waiting" });
  } catch (error) {
    console.error("Error checking Mux upload status:", error);
    return NextResponse.json({ error: "Failed to check status" }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const { assetId, title } = await req.json();

    if (!assetId || !title) {
      return NextResponse.json(
        { error: "Missing assetId or title" },
        { status: 400 }
      );
    }

    const muxClient = new Mux({
      tokenId: process.env.MUX_TOKEN_ID!,
      tokenSecret: process.env.MUX_TOKEN_SECRET!,
    });

    await muxClient.video.assets.update(assetId, {
      passthrough: title.trim(),
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error updating Mux asset title:", error);
    return NextResponse.json(
      { error: "Failed to update Mux asset title", details: error instanceof Error ? error.message : String(error) },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const assetId = searchParams.get("assetId");

  if (!assetId) {
    return NextResponse.json({ error: "Missing assetId" }, { status: 400 });
  }

  try {
    const muxClient = new Mux({
      tokenId: process.env.MUX_TOKEN_ID!,
      tokenSecret: process.env.MUX_TOKEN_SECRET!,
    });

    await muxClient.video.assets.delete(assetId);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting Mux asset:", error);
    return NextResponse.json({ error: "Failed to delete Mux asset" }, { status: 500 });
  }
}
