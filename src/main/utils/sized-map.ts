/**
 * `Map` z bieżącą sumą rozmiarów wartości. Cache okładek potrzebuje limitu
 * bajtów; bez licznika każde wstawienie sumowało wszystkie wpisy (O(n²) przy
 * ładowaniu tysięcy okładek). `sizeOf` musi zwracać stały rozmiar dla wartości
 * (w praktyce długość stringa z data URL).
 */
export class SizedMap<K, V> extends Map<K, V> {
  private bytes = 0;

  constructor(private readonly sizeOf: (value: V) => number) {
    super();
  }

  override set(key: K, value: V): this {
    if (super.has(key)) this.bytes -= this.sizeOf(super.get(key) as V);
    super.set(key, value);
    this.bytes += this.sizeOf(value);
    return this;
  }

  override delete(key: K): boolean {
    if (!super.has(key)) return false;
    this.bytes -= this.sizeOf(super.get(key) as V);
    return super.delete(key);
  }

  override clear(): void {
    super.clear();
    this.bytes = 0;
  }

  get totalBytes(): number {
    return this.bytes;
  }
}
