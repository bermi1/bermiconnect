<?php
declare(strict_types=1);

namespace BermiTechs\BermiConnect\Resource;

use BermiTechs\BermiConnect\BermiConnect;

final class Wallet
{
    public function __construct(private readonly BermiConnect $client) {}

    /** @return array<string,mixed> {price_per_sms_tzs, min_sms, tiers, packages, methods, sandbox} */
    public function packages(): array
    {
        return $this->client->request('GET', '/wallet/packages')['data'];
    }

    /** @return array<string,mixed> {sms, price_per_sms_tzs, amount_tzs, credit_tzs, bonus_tzs} */
    public function quote(int $sms): array
    {
        return $this->client->request('POST', '/wallet/quote', ['sms' => $sms])['data'];
    }

    /**
     * Start a purchase. method: mpesa, airtel, mixx, halopesa, tpesa or card. Poll payment($id) while "pending".
     * @param array{sms:int, method:string, phone?:string} $params
     * @return array<string,mixed>
     */
    public function buy(array $params): array
    {
        return $this->client->request('POST', '/wallet/buy', $params)['data'];
    }

    /** @return array<string,mixed> */
    public function payment(string $id): array
    {
        return $this->client->request('GET', '/wallet/payments/' . rawurlencode($id))['data'];
    }
}
