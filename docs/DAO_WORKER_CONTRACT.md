# DAO worker boundary
Validates unified offline worker output against expected original digest, page inventory and OCR coverage before creating bounded AI batches. No provider call, public upload, or automatic completeness claims. An expected digest must come from trusted original bytes; this function is not itself a file integrity verification. Mixed image/text pages still require review.
