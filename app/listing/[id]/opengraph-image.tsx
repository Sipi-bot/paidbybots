import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default async function ListingOpenGraphImage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          background: '#14182b',
          color: '#eef2ff',
          padding: 80,
        }}
      >
        <div style={{ fontSize: 28, color: '#5eead4' }}>PaidByBots</div>
        <div style={{ fontSize: 56, fontWeight: 700, marginTop: 16 }}>Verified x402 endpoint</div>
        <div style={{ fontSize: 24, marginTop: 24 }}>{id}</div>
      </div>
    ),
    size
  );
}
