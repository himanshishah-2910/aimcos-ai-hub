import { NextResponse } from 'next/server';

export function middleware(req) {
  const has = req.cookies.get('ah_token')?.value;
  if (!has) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ['/((?!login|api|_next|favicon|icon|.*\\..*).*)'],
};
