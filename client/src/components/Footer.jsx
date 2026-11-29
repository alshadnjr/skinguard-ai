import React from 'react';
import { NavLink } from 'react-router-dom';

export default function Footer() {
  return (
    <footer>
      <div style={{ marginBottom: '8px', display: 'flex', justifyContent: 'center', gap: '16px', flexWrap: 'wrap' }}>
        <NavLink to="/about" style={{ color: 'inherit', textDecoration: 'underline' }}>
          About Project
        </NavLink>
        <NavLink to="/responsible-ai" style={{ color: 'inherit', textDecoration: 'underline' }}>
          Responsible AI &amp; Fairness Disclosures
        </NavLink>
      </div>
      This application provides experimental AI-assisted skin image screening and wound monitoring.
      It cannot diagnose skin diseases or confirm skin cancer. AI results may be inaccurate, and some
      conditions may be missed. Only a qualified healthcare professional can provide a diagnosis.
      Skin cancer can only be confirmed through appropriate clinical examination and biopsy.
      <br />
      Privacy &amp; Data Security: Uploaded images are transmitted securely to the server and stored privately
      under your authenticated account. Images are never made public or accessible to other users.
    </footer>
  );
}
