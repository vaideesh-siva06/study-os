import { NextRequest, NextResponse } from "next/server";
import { verifyAuthToken } from "@/lib/jwt";

export async function GET(req: NextRequest) {
    const token = req.cookies.get("auth_token")?.value;
    if (!token) {
        return NextResponse.json({ user: null }, { status: 401 });
    }

    const user = await verifyAuthToken(token);
    if (!user) {
        return NextResponse.json({ user: null }, { status: 401 });
    }

    return NextResponse.json({ user });
}
