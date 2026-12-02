const AppLoader = () => (
  <div style={{
    minHeight: '100vh',
    background: 'var(--bg-main)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }}>
    <style>
      {`
        @keyframes dudukan-loader-spin {
          to { transform: rotate(360deg); }
        }
      `}
    </style>
    <div style={{
      width: '92px',
      height: '92px',
      borderRadius: '50%',
      position: 'relative',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(4, 118, 75, 0.08)',
      boxShadow: '0 16px 44px rgba(4, 118, 75, 0.14)',
    }}>
      <div style={{
        position: 'absolute',
        inset: '7px',
        borderRadius: '50%',
        border: '3px solid rgba(4, 118, 75, 0.14)',
        borderTopColor: '#04764b',
        animation: 'dudukan-loader-spin 0.85s linear infinite',
      }} />
      <img
        src="/sampa-electro.png"
        alt="Dudukan"
        style={{
          width: '58px',
          height: '58px',
          objectFit: 'contain',
          display: 'block',
          position: 'relative',
          zIndex: 1,
        }}
      />
    </div>
  </div>
);

export default AppLoader;
