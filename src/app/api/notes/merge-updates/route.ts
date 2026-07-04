import { NextResponse } from "next/server";

export async function POST(req: Request) {
   try {
      let body = {};
      try {
         body = await req.json();
      } catch (e) {
         return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      const API_URL = process.env.NODE_ENV === "production" 
         ? "https://extractor-api-r928.onrender.com" 
         : process.env.NEXT_PUBLIC_API_URL ;

      const res = await fetch(`${API_URL}/api/notes/merge-updates`, {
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
      console.error("[Notes Merge Proxy] Pipeline Crash:", error);
      return NextResponse.json({ error: error.message || "Internal Server Error" }, { status: 500 });
   }
}
