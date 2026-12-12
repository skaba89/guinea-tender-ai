FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends libpango-1.0-0 libpangoft2-1.0-0 fonts-dejavu-core fonts-crosextra-carlito poppler-utils tesseract-ocr tesseract-ocr-fra tesseract-ocr-eng && rm -rf /var/lib/apt/lists/*
RUN pip install --no-cache-dir weasyprint==66.0 pypdf==6.1.3
WORKDIR /app
COPY scripts/render-proposal-pdf.py scripts/render-service.py scripts/extract-dao-pdf.py scripts/ocr-dao-page.py scripts/process-dao-pdf.py /app/
RUN useradd --uid 10001 --create-home worker
USER 10001:10001
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
ENTRYPOINT ["python"]
