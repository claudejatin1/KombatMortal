"""Half-size copies of the biggest textures, so phones on Low and Medium download far less. Run after the other steps."""
import cv2, glob, os
A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'frontend', 'assets')
def shrink(src, dst):
    a = cv2.imread(src, -1); b = cv2.resize(a, (a.shape[1] // 2, a.shape[0] // 2), interpolation=cv2.INTER_AREA); os.makedirs(os.path.dirname(dst), exist_ok=True)
    if dst.endswith('.webp'): cv2.imwrite(dst, b, [cv2.IMWRITE_WEBP_QUALITY, 88])
    else: cv2.imwrite(dst, b, [1, 84, cv2.IMWRITE_JPEG_SAMPLING_FACTOR, cv2.IMWRITE_JPEG_SAMPLING_FACTOR_444, cv2.IMWRITE_JPEG_OPTIMIZE, 1])
    return os.path.getsize(src), os.path.getsize(dst)
t = [0, 0]
for f in sorted(glob.glob(A + '/arenas/*.webp') + glob.glob(A + '/arenas/*.jpg') + glob.glob(A + '/textures/gear_*')):
    s = shrink(f, os.path.join(os.path.dirname(f), 's', os.path.basename(f))); t[0] += s[0]; t[1] += s[1]
print('full', t[0] // 1024, 'KB  small', t[1] // 1024, 'KB')
