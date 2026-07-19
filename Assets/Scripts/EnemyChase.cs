using UnityEngine;

// Простой враг: идёт к игроку и останавливается рядом.
// Игрок ищется по тегу "Player".
public class EnemyChase : MonoBehaviour
{
    public float speed = 2f;          // скорость движения
    public float stopDistance = 1.5f; // на каком расстоянии остановиться

    private Transform player;

    void Start()
    {
        GameObject p = GameObject.FindGameObjectWithTag("Player");
        if (p != null)
            player = p.transform;
        else
            Debug.LogWarning("EnemyChase: не найден объект с тегом Player");
    }

    void Update()
    {
        if (player == null) return;

        // Цель на той же высоте, что и враг (чтобы не «зарывался» и не взлетал).
        Vector3 target = new Vector3(player.position.x, transform.position.y, player.position.z);

        float dist = Vector3.Distance(transform.position, target);
        if (dist > stopDistance)
        {
            transform.position = Vector3.MoveTowards(transform.position, target, speed * Time.deltaTime);
            transform.LookAt(target); // повернуться лицом к игроку
        }
    }
}
