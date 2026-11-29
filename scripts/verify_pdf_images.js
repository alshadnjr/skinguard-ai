import { jsPDF } from 'jspdf';
import fs from 'fs';
import path from 'path';

// Read an actual image from uploads to test base64 embedding in jsPDF
const samplePath = path.resolve('server/uploads/img_a6ab2e7876c61d9bb2ea75e1e9663eaa.jpg');
const sampleBytes = fs.readFileSync(samplePath);
const sampleBase64 = `data:image/jpeg;base64,${sampleBytes.toString('base64')}`;

const gradcamPath = path.resolve('server/uploads/gradcam_6f766d098913d6b9ee5d179d01a3a32a.jpg');
const gradcamBytes = fs.readFileSync(gradcamPath);
const gradcamBase64 = `data:image/jpeg;base64,${gradcamBytes.toString('base64')}`;

async function verifyPdf() {
  console.log('[*] Testing PDF generation with embedded images...');
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  doc.text('SkinGuard AI Screening Report - Image Verification', 14, 20);

  // Add original image
  doc.addImage(sampleBase64, 'JPEG', 14, 30, 80, 80);

  // Add Grad-CAM heatmap
  doc.addImage(gradcamBase64, 'JPEG', 104, 30, 80, 80);

  const pdfOutput = doc.output('arraybuffer');
  const outPath = path.resolve('scratch/test_report.pdf');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(pdfOutput));

  console.log(`[✓] PDF created successfully (${pdfOutput.byteLength} bytes) at: ${outPath}`);
  
  // Verify byte size indicates images were indeed embedded
  if (pdfOutput.byteLength > sampleBytes.length + gradcamBytes.length * 0.5) {
    console.log('[✓] Verified: PDF contains embedded original image and Grad-CAM heatmap streams!');
  } else {
    throw new Error('PDF byte size too small - images may have failed to embed');
  }
}

verifyPdf().catch((err) => {
  console.error('[!] Error:', err);
  process.exit(1);
});

