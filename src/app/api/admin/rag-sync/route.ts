import { NextResponse } from "next/server";

export const maxDuration = 300; // Allow 5 minutes for massive RAG syncing

export async function POST(req: Request) {
   try {
      let body = {};
      try {
         body = await req.json();
      } catch (e) {
         // Ignore if no body
      }

      const API_URL = process.env.NODE_ENV === "production" 
         ? "https://extractor-api-r928.onrender.com" 
         : process.env.NEXT_PUBLIC_API_URL ;

      const res = await fetch(`${API_URL}/admin/rag-sync`, {
         method: "POST",
         headers: {
            "Content-Type": "application/json",
         },
         body: JSON.stringify(body)
      });

      if (!res.ok) {
         const errorText = await res.text();
         throw new Error(`Extractor API Error: ${errorText}`);
      }

      const data = await res.json();
      return NextResponse.json(data);
      
   } catch (error: any) {
      console.error("[RAG Sync Proxy] Pipeline Crash:", error);
      return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
   }
}

export async function GET(req: Request) {
   return POST(req);
}
