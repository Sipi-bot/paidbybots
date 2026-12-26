import { ImageResponse } from 'next/og';

export const size = { width: 1200, height: 630 };
export const contentType = 'image/png';

export default function OpenGraphImage() {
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
        <div style={{ fontSize: 22, color: '#5eead4' }}>Verified agent-payable APIs</div>
        <div style={{ fontSize: 72, fontWeight: 700, marginTop: 16 }}>PaidByBots</div>
        <div style={{ fontSize: 32, marginTop: 24, color: '#fdba74' }}>Find an API, or list yours for free.</div>
      </div>
    ),
    size
  );
}
