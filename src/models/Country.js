const FLAG_HEIGHTS = [20, 24, 40, 60, 80, 120, 240];

export class Country {
  constructor(countryCode) {
    this.countryCode = String(countryCode).toLowerCase();
  }

  flagImg(useEmojiFlag = true, marginLeft = 0, height = 12, width = 16) {
    const img = document.createElement("img");
    img.src = useEmojiFlag
      ? `https://flagcdn.com/${width}x${height}/${this.countryCode}.png`
      : `https://flagcdn.com/h${Country.getClosestFlagHeight(height)}/${this.countryCode}.png`;
    img.alt = this.countryCode;
    img.style.marginLeft = `${marginLeft}px`;
    img.style.verticalAlign = "middle";
    img.style.width = `${width}px`;
    img.style.height = `${height}px`;
    return img;
  }

  static getClosestFlagHeight(height) {
    return FLAG_HEIGHTS.reduce((closest, current) =>
      Math.abs(current - height) < Math.abs(closest - height) ? current : closest,
    );
  }
}
